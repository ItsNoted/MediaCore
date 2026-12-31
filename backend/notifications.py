"""Durable notification outbox for the owner's existing ntfy topic."""

import sqlite3, time, logging, os, requests, threading
import movie_alerts
from datetime import datetime
import runtime_config as config

KINDS = {
    "sabnzbd": "downloaded",
    "sonarr": "imported",
    "radarr": "imported",
    "sonarr-grab": "snatched",
    "radarr-grab": "snatched",
    movie_alerts.SOURCE: movie_alerts.KIND,
}


def db(state):
    f = state / "notifications.sqlite3"
    c = sqlite3.connect(f, timeout=8)
    c.row_factory = sqlite3.Row
    c.execute(
        "CREATE TABLE IF NOT EXISTS preferences(kind TEXT PRIMARY KEY, enabled INTEGER NOT NULL)"
    )
    c.execute(
        "CREATE TABLE IF NOT EXISTS cursors(source TEXT PRIMARY KEY, ts REAL NOT NULL)"
    )
    c.execute(
        "CREATE TABLE IF NOT EXISTS events(source TEXT NOT NULL, ident TEXT NOT NULL, ts REAL NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL, PRIMARY KEY(source,ident))"
    )
    for k in ("downloaded", "imported", "snatched"):
        c.execute("INSERT OR IGNORE INTO preferences VALUES (?,1)", (k,))
    c.execute("INSERT OR IGNORE INTO preferences VALUES (?,0)", (movie_alerts.KIND,))
    for source in KINDS:
        if source == movie_alerts.SOURCE:
            continue
        c.execute("INSERT OR IGNORE INTO cursors VALUES (?,?)", (source, time.time()))
    c.commit()
    os.chmod(f, 0o600)
    return c


def settings(state):
    with db(state) as c:
        prefs = {
            r["kind"]: bool(r["enabled"])
            for r in c.execute("SELECT * FROM preferences")
        }
        return {
            **prefs,
            "topic": config.ntfy_url(),
            "tokenConfigured": bool(config.ntfy_token()),
            "pending": c.execute(
                "SELECT COUNT(*) FROM events WHERE status='pending'"
            ).fetchone()[0],
        }


def save_settings(state, d):
    if any(type(d.get(k)) is not bool for k in ("downloaded", "imported", "snatched")):
        raise ValueError("Invalid notification settings")
    if movie_alerts.KIND in d and type(d[movie_alerts.KIND]) is not bool:
        raise ValueError("Invalid notification settings")
    with db(state) as c:
        for kind in ("downloaded", "imported", "snatched", movie_alerts.KIND):
            if kind not in d:
                continue
            c.execute(
                "UPDATE preferences SET enabled=? WHERE kind=?", (int(d[kind]), kind)
            )
            if not d[kind]:
                for source, k in KINDS.items():
                    if k == kind:
                        c.execute(
                            "UPDATE events SET status='disabled' WHERE source=? AND status='pending'",
                            (source,),
                        )
    return settings(state)


def ts(value):
    try:
        return (
            float(value)
            if isinstance(value, (int, float))
            else datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()
        )
    except (TypeError, ValueError, AttributeError):
        return 0


def media_name(media, fallback="Media"):
    media = media or {}
    name = str(media.get("title") or fallback).strip()
    year = media.get("year")
    try:
        year = int(year)
    except (ValueError, TypeError):
        year = 0
    if 1800 <= year <= 2200 and not name.endswith(f"({year})"):
        name += f" ({year})"
    return name



def episode_details(episode):
    """Return only verified season/episode numbers, including season-zero specials."""
    episode = episode or {}
    try:
        season = int(episode["seasonNumber"])
        number = int(episode["episodeNumber"])
    except (KeyError, TypeError, ValueError):
        return None
    if season < 0 or number < 0:
        return None
    return (season, number), str(episode.get("title") or "").strip()


def episode_labels(episodes):
    if not episodes:
        return "Episode details unavailable"
    if len(episodes) == 1:
        (season, number), title = next(iter(episodes.items()))
        return f"S{season:02d}E{number:02d}" + (f" · {title}" if title else "")
    # Compact season packs while keeping the actual episode numbers visible.
    groups = []
    for season, number in sorted(episodes):
        if groups and groups[-1][0] == season and groups[-1][2] + 1 == number:
            groups[-1] = (season, groups[-1][1], number)
        else:
            groups.append((season, number, number))
    labels = [
        f"S{season:02d}E{first:02d}" + (f"–E{last:02d}" if last != first else "")
        for season, first, last in groups
    ]
    return ", ".join(labels)


def add_episode(episodes, episode):
    detail = episode_details(episode)
    if detail:
        key, title = detail
        if key not in episodes or title:
            episodes[key] = title


def tv_alert_body(series, episode):
    episodes = {}
    add_episode(episodes, episode)
    return media_name(series, "TV series") + " · " + episode_labels(episodes)


def collect(source, watermark, arr, sab):
    page = 1
    seen = set()
    events = []
    tv_grabs = {}
    service = source.removesuffix("-grab")
    grab = source.endswith("-grab")
    while True:
        if source == "sabnzbd":
            j = sab("history", start=(page - 1) * 100, limit=100)["history"]
            rows = j.get("slots", [])
            total = j.get("noofslots", None)
        else:
            p = {
                "page": page,
                "pageSize": 100,
                "sortKey": "date",
                "sortDirection": "descending",
                "eventType": 1 if grab else 3,
            }
            p.update(
                {"includeSeries": "true", "includeEpisode": "true"}
                if service == "sonarr"
                else {"includeMovie": "true"}
            )
            j = arr(service, "history", params=p)
            rows = j.get("records", [])
            total = j.get("totalRecords")
        if not rows:
            break
        older = False
        new_page = False
        for x in rows:
            rawid = x.get("nzo_id") if source == "sabnzbd" else x.get("id")
            if rawid is None or rawid in seen:
                continue
            seen.add(rawid)
            new_page = True
            when = ts(x.get("completed") if source == "sabnzbd" else x.get("date"))
            if when <= watermark:
                older = True
                continue
            if source == "sabnzbd":
                if str(x.get("status")).lower() != "completed":
                    continue
                title = "Download completed"
                body = x.get("name") or "SABnzbd download"
            elif grab and x.get("eventType") == "grabbed":
                title = "Snatched"
                if service == "sonarr":
                    body = tv_alert_body(x.get("series"), x.get("episode"))
                else:
                    body = media_name(x.get("movie"), "Movie release")
            elif not grab and x.get("eventType") == "downloadFolderImported":
                title = "Added to library"
                if service == "sonarr":
                    body = tv_alert_body(x.get("series"), x.get("episode"))
                else:
                    body = media_name(x.get("movie"), "Movie imported")
            else:
                continue
            if grab and x.get("downloadId"):
                rawid = x["downloadId"]
                if service == "sonarr":
                    # Preserve one alert per download, but retain every episode
                    # represented by the history rows for that release.
                    key = str(rawid)
                    group = tv_grabs.setdefault(key, {
                        "when": when, "series": {},
                    })
                    group["when"] = max(group["when"], when)
                    name = media_name(x.get("series"), "TV series")
                    episodes = group["series"].setdefault(name, {})
                    add_episode(episodes, x.get("episode"))
                    continue
            events.append((str(rawid), when, title, str(body)))
        if (
            not new_page
            or older
            or len(rows) < 100
            or (isinstance(total, int) and page * 100 >= total)
        ):
            break
        page += 1
    for ident, group in tv_grabs.items():
        text = "; ".join(
            name + " · " + episode_labels(episodes)
            for name, episodes in group["series"].items()
        )
        events.append((ident, group["when"], "Snatched", text))
    return events


def poll(state, arr, sab):
    for source, kind in KINDS.items():
        if source == movie_alerts.SOURCE:
            continue
        try:
            with db(state) as c:
                watermark = c.execute(
                    "SELECT ts FROM cursors WHERE source=?", (source,)
                ).fetchone()[0]
            events = collect(source, watermark, arr, sab)
            with db(state) as c:
                enabled = c.execute(
                    "SELECT enabled FROM preferences WHERE kind=?", (kind,)
                ).fetchone()[0]
                for ident, when, title, body in events:
                    c.execute(
                        "INSERT OR IGNORE INTO events VALUES (?,?,?,?,?,?)",
                        (
                            source,
                            ident,
                            when,
                            title,
                            body,
                            "pending" if enabled else "disabled",
                        ),
                    )
                if events:
                    c.execute(
                        "UPDATE cursors SET ts=MAX(ts,?) WHERE source=?",
                        (max(x[1] for x in events) - 1, source),
                    )
                else:
                    c.execute(
                        "UPDATE cursors SET ts=MAX(ts,?) WHERE source=?",
                        (time.time() - 2, source),
                    )
        except Exception:
            logging.warning("Notification history unavailable for %s", source)


def publish(title, body):
    url = config.ntfy_url()
    if not url:
        raise RuntimeError("ntfy not configured")
    token = config.ntfy_token()
    response = requests.post(
        url,
        data=body.encode("utf-8"),
        headers={
            **({"Authorization": "Bearer " + token} if token else {}),
            "Title": title,
            "Priority": "4" if title == "Added to library" else "3",
            "Tags": (
                "open_file_folder"
                if title == "Added to library"
                else (
                    "arrow_down"
                    if title == "Snatched"
                    else (
                        "clapper"
                        if title == "Release Available"
                        else "white_check_mark"
                    )
                )
            ),
            "Content-Type": "text/plain; charset=utf-8",
        },
        timeout=8,
        allow_redirects=False,
    )
    if not response.ok:
        raise RuntimeError("ntfy rejected notification")


def resolve_sab_title(arr, download_id):
    if not download_id:
        return None
    matches = {}
    for service in ("radarr", "sonarr"):
        params = {
            "downloadId": download_id,
            "page": 1,
            "pageSize": 100,
            "sortKey": "date",
            "sortDirection": "descending",
        }
        params.update(
            {"includeMovie": "true"}
            if service == "radarr"
            else {"includeSeries": "true", "includeEpisode": "true"}
        )
        seen = set()
        while True:
            try:
                j = arr(service, "history", params=params)
            except Exception:
                break
            rows = j.get("records", [])
            fresh = 0
            for x in rows:
                record = x.get("id")
                if record in seen:
                    continue
                seen.add(record)
                fresh += 1
                if (
                    str(x.get("downloadId") or "").casefold()
                    != str(download_id).casefold()
                ):
                    continue
                media = x.get("movie") if service == "radarr" else x.get("series")
                if not media or not media.get("title"):
                    continue
                key = (service, media.get("id"), media_name(media))
                items = matches.setdefault(key, {})
                if service == "sonarr":
                    add_episode(items, x.get("episode"))
            if (
                not rows
                or not fresh
                or len(rows) < 100
                or params["page"] * 100 >= j.get("totalRecords", 0)
            ):
                break
            params["page"] += 1
    if len(matches) != 1:
        return None
    (service, _, title), episodes = next(iter(matches.items()))
    if service == "sonarr":
        return title + " · " + episode_labels(episodes)
    return title


def drain(state, publisher=publish, arr=None):
    with db(state) as c:
        pending = c.execute(
            "SELECT * FROM events WHERE status='pending' ORDER BY ts"
        ).fetchall()
    for r in pending:
        try:
            with db(state) as c:
                enabled = c.execute(
                    "SELECT enabled FROM preferences WHERE kind=?",
                    (KINDS[r["source"]],),
                ).fetchone()[0]
                cur = c.execute(
                    "SELECT status FROM events WHERE source=? AND ident=?",
                    (r["source"], r["ident"]),
                ).fetchone()
                if not enabled or cur[0] != "pending":
                    continue
            body = r["body"]
            if r["source"] == "sabnzbd" and arr is not None:
                body = (
                    resolve_sab_title(arr, r["ident"]) or "Unmatched SABnzbd download"
                )
            publisher(r["title"], body)
            with db(state) as c:
                c.execute(
                    "UPDATE events SET body=? WHERE source=? AND ident=?",
                    (body, r["source"], r["ident"]),
                )
            with db(state) as c:
                c.execute(
                    "UPDATE events SET status='sent' WHERE source=? AND ident=?",
                    (r["source"], r["ident"]),
                )
        except Exception:
            logging.warning("Notification delivery pending")
            break


def worker(state, arr, sab):
    threading.Thread(
        target=movie_alerts.worker,
        args=(state, arr, db, media_name, config.ntfy_url),
        daemon=True,
        name="movie-availability",
    ).start()
    while True:
        try:
            if config.ntfy_url():
                poll(state, arr, sab)
                drain(state, arr=arr)
        except Exception:
            logging.warning("Notification worker unavailable")
        time.sleep(20)
