"""Read only, bounded recent activity from native service history."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import math
import sqlite3

KINDS = {
    "grabbed": "grabbed",
    "downloadFolderImported": "imported",
    "downloadFailed": "download-failed",
    "downloadImportFailed": "import-failed",
    "episodeFileDeleted": "removed",
    "movieFileDeleted": "removed",
    "episodeFileRenamed": "renamed",
    "movieFileRenamed": "renamed",
    "downloadIgnored": "ignored",
}


def timestamp(value):
    try:
        if isinstance(value, (int, float)):
            result = float(value)
        elif isinstance(value, str):
            try:
                result = float(value)
            except ValueError:
                parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
                if parsed.tzinfo is None:
                    return None
                result = parsed.timestamp()
        else:
            return None
        return result if math.isfinite(result) and result > 0 else None
    except (ValueError, OverflowError, TypeError):
        return None


def short(value, limit=220):
    return value.strip()[:limit] if isinstance(value, str) else ""


def arr_event(service, row):
    kind = KINDS.get(row.get("eventType"))
    when = timestamp(row.get("date"))
    ident = row.get("id")
    if not kind or when is None or type(ident) is not int:
        return None
    media = row.get("series" if service == "sonarr" else "movie") or {}
    episode = row.get("episode") or {}
    title = (
        short(media.get("title")) or short(row.get("sourceTitle")) or "Unknown title"
    )
    year = media.get("year")
    if type(year) is int and 1800 <= year <= 2200 and not title.endswith(f"({year})"):
        title += f" ({year})"
    parts = []
    season, number = episode.get("seasonNumber"), episode.get("episodeNumber")
    if type(season) is int and type(number) is int:
        parts.append(f"S{season:02d}E{number:02d}")
    if short(episode.get("title")):
        parts.append(short(episode.get("title")))
    quality = (row.get("quality") or {}).get("quality") or {}
    if short(quality.get("name")):
        parts.append(short(quality.get("name")))
    return dict(
        id=f"{service}:{ident}",
        source=service,
        kind=kind,
        timestamp=when,
        title=title,
        detail=" · ".join(parts),
    )


def sab_event(row):
    status = str(row.get("status", "")).lower()
    kind = {"completed": "downloaded", "failed": "download-failed"}.get(status)
    when = timestamp(row.get("completed"))
    ident = short(row.get("nzo_id"))
    if not kind or when is None or not ident:
        return None
    return dict(
        id=f"sabnzbd:{ident}",
        source="sabnzbd",
        kind=kind,
        timestamp=when,
        title=short(row.get("name")) or "SABnzbd download",
        detail=short(row.get("size")),
    )


def saved_downloads(state):
    # Notification history records genuine completed SAB events even if native
    # history has subsequently been cleared. Never emit or change notifications.
    path = state / "notifications.sqlite3"
    if not path.is_file():
        return []
    with sqlite3.connect(path.as_uri() + "?mode=ro", uri=True, timeout=2) as conn:
        rows = conn.execute(
            "SELECT ident,ts,body FROM events WHERE source='sabnzbd' ORDER BY ts DESC LIMIT 100"
        ).fetchall()
    return [
        dict(
            id=f"sabnzbd:{ident}",
            source="sabnzbd",
            kind="downloaded",
            timestamp=when,
            title=short(body) or "SABnzbd download",
            detail="",
        )
        for ident, raw, body in rows
        if (when := timestamp(raw)) is not None and isinstance(ident, str)
    ]


def recent_activity(state, arr, sab):
    def read(source):
        if source == "sabnzbd":
            rows = sab("history", limit=100)["history"].get("slots", [])
            return [event for row in rows if (event := sab_event(row))]
        params = {
            "page": 1,
            "pageSize": 100,
            "sortKey": "date",
            "sortDirection": "descending",
        }
        params.update(
            {"includeSeries": "true", "includeEpisode": "true"}
            if source == "sonarr"
            else {"includeMovie": "true"}
        )
        rows = arr(source, "history", params=params).get("records", [])
        return [event for row in rows if (event := arr_event(source, row))]

    results, unavailable = {}, []
    with ThreadPoolExecutor(max_workers=3) as pool:
        jobs = {
            source: pool.submit(read, source)
            for source in ("sonarr", "radarr", "sabnzbd")
        }
        for source, future in jobs.items():
            try:
                for event in future.result():
                    results[event["id"]] = event
            except Exception:
                unavailable.append(source)
    try:
        for event in saved_downloads(state):
            results.setdefault(event["id"], event)
    except (sqlite3.Error, OSError, ValueError):
        unavailable.append("saved history")
    records = sorted(
        results.values(), key=lambda e: (e["timestamp"], e["id"]), reverse=True
    )
    return {"events": records[:100], "unavailable": unavailable}
