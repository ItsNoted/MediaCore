"""Read-only collection of SAB traffic and attributable Arr download outcomes."""

import logging
import math
import os
import sqlite3
import threading
import time
from collections import defaultdict
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone

PERIODS = (7, 30, 90)
SAMPLE_INTERVAL = 15
HISTORY_INTERVAL = 120
SERVICES = ("sonarr", "radarr")
EVENTS = ("grabbed", "downloadFolderImported", "downloadFailed")
SCHEMA = """
CREATE TABLE IF NOT EXISTS traffic_days(day TEXT PRIMARY KEY, bytes INTEGER NOT NULL, observed REAL NOT NULL);
CREATE TABLE IF NOT EXISTS speed_days(day TEXT PRIMARY KEY, bytes INTEGER NOT NULL, seconds REAL NOT NULL);
CREATE TABLE IF NOT EXISTS arr_events(service TEXT NOT NULL, event_id INTEGER NOT NULL,
    kind TEXT NOT NULL, timestamp REAL NOT NULL, download_id TEXT NOT NULL, indexer TEXT,
    PRIMARY KEY(service,event_id));
CREATE INDEX IF NOT EXISTS arr_events_download ON arr_events(service,download_id);
CREATE INDEX IF NOT EXISTS arr_events_timestamp ON arr_events(timestamp);
CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, value REAL NOT NULL);
"""


@contextmanager
def db(state):
    state.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = state / "download-statistics.sqlite3"
    conn = sqlite3.connect(path, timeout=8)
    try:
        os.chmod(path, 0o600)
        conn.execute("PRAGMA busy_timeout=8000")
        with conn:
            yield conn
    finally:
        conn.close()


def initialize(state):
    with db(state) as conn:
        conn.executescript(SCHEMA)
        conn.execute(
            "INSERT OR IGNORE INTO meta VALUES('speed_started',?)", (time.time(),)
        )


def set_meta(conn, key, value):
    conn.execute(
        "INSERT INTO meta VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        (key, value),
    )


def get_meta(conn, key):
    row = conn.execute("SELECT value FROM meta WHERE key=?", (key,)).fetchone()
    return row[0] if row else None


def valid_int(value):
    return (
        isinstance(value, int)
        and not isinstance(value, bool)
        and 0 <= value <= 2**63 - 1
    )


def parse_daily(stats, today):
    """Native NNTP bytes by date, across servers currently listed by SAB."""
    servers = stats.get("servers")
    if not isinstance(servers, dict):
        raise ValueError("Missing SAB server statistics")
    daily = defaultdict(int)
    lower = today - timedelta(days=95)
    for row in servers.values():
        if not isinstance(row, dict) or not isinstance(row.get("daily"), dict):
            raise ValueError("Missing SAB server daily statistics")
        for raw_day, count in row["daily"].items():
            try:
                day = date.fromisoformat(raw_day)
            except (TypeError, ValueError):
                continue
            if lower <= day <= today and valid_int(count):
                daily[day.isoformat()] += count
    # SAB's aggregate today includes all recorded server traffic, including a
    # server no longer listed.  Both are actual native traffic counters.
    if valid_int(stats.get("day")):
        daily[today.isoformat()] = stats["day"]
    return {day: count for day, count in daily.items() if valid_int(count)}


def is_active(queue):
    try:
        kbpersec = float(queue.get("kbpersec"))
        return math.isfinite(kbpersec) and kbpersec > 0 and not queue.get("paused")
    except (TypeError, ValueError):
        return False


def traffic_sample(state, stats, queue, now, previous=None):
    """Record SAB day totals. Rate uses actual aggregate counter differences
    over contiguous sampled active intervals; no idle or restart-gap estimates."""
    today = datetime.fromtimestamp(now).date()
    totals = parse_daily(stats, today)
    counter = stats.get("total")
    sample = (
        (now, today.isoformat(), counter, is_active(queue))
        if valid_int(counter)
        else None
    )
    with db(state) as conn:
        conn.executemany(
            "INSERT INTO traffic_days VALUES(?,?,?) ON CONFLICT(day) DO UPDATE SET bytes=excluded.bytes,observed=excluded.observed",
            [(day, count, now) for day, count in totals.items()],
        )
        if sample and previous:
            prior_time, prior_day, prior_total, prior_active = previous
            elapsed = now - prior_time
            delta = counter - prior_total
            if (
                sample[1] == prior_day
                and prior_active
                and sample[3]
                and 0 < elapsed <= SAMPLE_INTERVAL * 3
                and delta > 0
            ):
                conn.execute(
                    "INSERT INTO speed_days VALUES(?,?,?) ON CONFLICT(day) DO UPDATE SET bytes=bytes+excluded.bytes,seconds=seconds+excluded.seconds",
                    (sample[1], delta, elapsed),
                )
        set_meta(conn, "traffic_ok", now)
        set_meta(conn, "traffic_error", 0)
    return sample


def history_timestamp(raw):
    try:
        value = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if value.tzinfo is None:
            return None
        return value.timestamp()
    except (AttributeError, TypeError, ValueError, OverflowError):
        return None


def store_history(state, service, rows, now):
    if service not in SERVICES or not isinstance(rows, list):
        raise ValueError("Invalid Arr history")
    values = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        kind = row.get("eventType")
        if kind not in EVENTS:
            continue
        ident = row.get("downloadId")
        event_id = row.get("id")
        ts = history_timestamp(row.get("date"))
        if (
            not valid_int(event_id)
            or not isinstance(ident, str)
            or not ident.strip()
            or len(ident) > 256
            or ts is None
        ):
            continue
        data = row.get("data") if isinstance(row.get("data"), dict) else {}
        name = data.get("indexer") if kind == "grabbed" else None
        name = name.strip()[:180] if isinstance(name, str) and name.strip() else None
        values.append((service, event_id, kind, ts, ident.strip().casefold(), name))
    with db(state) as conn:
        conn.executemany(
            "INSERT INTO arr_events VALUES(?,?,?,?,?,?) ON CONFLICT(service,event_id) DO UPDATE SET kind=excluded.kind,timestamp=excluded.timestamp,download_id=excluded.download_id,indexer=excluded.indexer",
            values,
        )
        set_meta(conn, service + "_ok", now)
        set_meta(conn, service + "_error", 0)


def summarize_outcomes(rows, start):
    """Resolve unique service+downloadId grabs, not episode rows or
    search/indexer health. Contradictory attribution and outcomes stay unknown."""
    groups = defaultdict(list)
    for service, kind, ts, download_id, indexer in rows:
        groups[(service, download_id)].append((kind, ts, indexer))
    result = defaultdict(
        lambda: {"imported": 0, "failed": 0, "unresolved": 0, "mixed": 0}
    )
    unattributed = 0
    for (service, _download_id), events in groups.items():
        grabs = [(ts, indexer) for kind, ts, indexer in events if kind == "grabbed"]
        if not grabs:
            continue
        first = min(ts for ts, _ in grabs)
        if first < start:
            continue
        names = {name.casefold(): name for _, name in grabs if name}
        if len(names) != 1:
            unattributed += 1
            continue
        normalized, display = next(iter(names.items()))
        outcome_types = {
            kind for kind, ts, _ in events if ts >= first and kind != "grabbed"
        }
        row = result[(service, normalized)]
        row["indexer"] = display
        row["service"] = service
        if (
            "downloadFolderImported" in outcome_types
            and "downloadFailed" in outcome_types
        ):
            row["mixed"] += 1
        elif "downloadFolderImported" in outcome_types:
            row["imported"] += 1
        elif "downloadFailed" in outcome_types:
            row["failed"] += 1
        else:
            row["unresolved"] += 1
    output = []
    for row in result.values():
        resolved = row["imported"] + row["failed"]
        row["grabs"] = resolved + row["unresolved"] + row["mixed"]
        row["resolved"] = resolved
        row["successRate"] = 100 * row["imported"] / resolved if resolved else None
        output.append(row)
    output.sort(
        key=lambda row: (-row["grabs"], row["indexer"].casefold(), row["service"])
    )
    return output, unattributed


def statistics_snapshot(state, days=30, now=None):
    if days not in PERIODS or isinstance(days, bool):
        raise ValueError("Invalid period")
    now = time.time() if now is None else now
    today = datetime.fromtimestamp(now).date()
    start_day = today - timedelta(days=days - 1)
    start = datetime.combine(start_day, datetime.min.time()).timestamp()
    with db(state) as conn:
        records = dict(
            conn.execute(
                "SELECT day,bytes FROM traffic_days WHERE day>=? AND day<=?",
                (str(start_day), str(today)),
            )
        )
        speed = conn.execute(
            "SELECT SUM(bytes),SUM(seconds) FROM speed_days WHERE day>=? AND day<=?",
            (str(start_day), str(today)),
        ).fetchone()
        outcomes = conn.execute(
            "SELECT service,kind,timestamp,download_id,indexer FROM arr_events WHERE timestamp<=? AND download_id IS NOT NULL",
            (now,),
        ).fetchall()
        indexers, unattributed = summarize_outcomes(outcomes, start)
        metadata = dict(conn.execute("SELECT key,value FROM meta"))
    traffic = [
        {"date": str(day), "bytes": records.get(str(day))}
        for day in (start_day + timedelta(days=i) for i in range(days))
    ]
    traffic_total = sum(records.values()) if records else None
    active_seconds = speed[1] or 0
    total_imported = sum(x["imported"] for x in indexers)
    total_failed = sum(x["failed"] for x in indexers)
    resolved = total_imported + total_failed
    return {
        "days": days,
        "today": str(today),
        "traffic": traffic,
        "todayBytes": records.get(str(today)),
        "totalBytes": traffic_total,
        "daysRecorded": len(records),
        "averageBytesPerSecond": speed[0] / active_seconds if active_seconds else None,
        "activeSampleSeconds": active_seconds,
        "speedStarted": metadata.get("speed_started"),
        "indexers": indexers,
        "unattributedGrabs": unattributed,
        "resolved": resolved,
        "imported": total_imported,
        "failed": total_failed,
        "successRate": 100 * total_imported / resolved if resolved else None,
        "sources": {
            key: {
                "checked": metadata.get(key + "_ok"),
                "stale": not metadata.get(key + "_ok")
                or bool(metadata.get(key + "_error"))
                or now - metadata[key + "_ok"]
                > (SAMPLE_INTERVAL * 4 if key == "traffic" else HISTORY_INTERVAL * 3),
            }
            for key in ("traffic", *SERVICES)
        },
    }


def record_error(state, source):
    try:
        with db(state) as conn:
            set_meta(conn, source + "_error", time.time())
    except Exception:
        pass


def traffic_worker(state, sab):
    previous = None
    while True:
        until = time.monotonic() + SAMPLE_INTERVAL
        try:
            stats = sab("server_stats")
            try:
                queue = sab("queue", limit=1)["queue"]
            except Exception:
                queue = {}
            previous = traffic_sample(state, stats, queue, time.time(), previous)
        except Exception:
            previous = None
            record_error(state, "traffic")
        time.sleep(max(1, until - time.monotonic()))


def history_worker(state, arr):
    while True:
        until = time.monotonic() + HISTORY_INTERVAL
        for service in SERVICES:
            try:
                now = time.time()
                with db(state) as conn:
                    checked = get_meta(conn, service + "_ok")
                # First collection backfills real available history. Later
                # collections allow overlap to catch late imports/failed rows.
                lower = max(now - 95 * 86400, (checked - 2 * 86400) if checked else 0)
                date_param = (
                    datetime.fromtimestamp(lower, timezone.utc)
                    .isoformat()
                    .replace("+00:00", "Z")
                )
                rows = arr(
                    service, "history/since", params={"date": date_param}, timeout=30
                )
                store_history(state, service, rows, now)
                with db(state) as conn:
                    conn.execute(
                        "DELETE FROM arr_events WHERE timestamp<?", (now - 97 * 86400,)
                    )
            except Exception:
                record_error(state, service)
        time.sleep(max(1, until - time.monotonic()))


def start(state, arr, sab):
    initialize(state)
    threading.Thread(
        target=traffic_worker, args=(state, sab), daemon=True, name="statistics-traffic"
    ).start()
    threading.Thread(
        target=history_worker,
        args=(state, arr),
        daemon=True,
        name="statistics-indexers",
    ).start()
