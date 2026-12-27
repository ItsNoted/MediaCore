"""Opt-in read-only Radarr checks. Search releases, never grab them."""

import logging
import re
import time

SOURCE = "radarr-available"
KIND = "available"
INTERVAL = 600
RECHECK = 86400
RETRY = 3600
# Also exclude workprints/unknown captures. Radarr quality ids are well-known.
BAD_QUALITY = {0, 24, 25, 26, 27}
BAD_SOURCE = {"unknown", "workprint", "cam", "telesync", "telecine"}
BAD_TITLE = re.compile(
    r"(?<![a-z0-9])(?:hd[ ._-]*(?:cam|ts|tc)|cam(?:rip)?|telesync|telecine|ts|tc|workprint)(?![a-z0-9])",
    re.I,
)


def allowed_qualities(items, parent=True):
    """A quality group must itself be enabled; allow enabled leaves only."""
    found = set()
    for item in items or []:
        if not isinstance(item, dict) or not parent or item.get("allowed") is not True:
            continue
        quality = item.get("quality") or {}
        if type(quality.get("id")) is int:
            found.add(quality["id"])
        found.update(allowed_qualities(item.get("items"), True))
    return found


def eligible(release, profile):
    # Interactive searches expose rejected candidates; require explicit approval.
    if (
        release.get("approved") is not True
        or release.get("rejected") is not False
        or release.get("temporarilyRejected") is True
        or release.get("downloadAllowed") is not True
        or release.get("rejections")
    ):
        return False
    q = (release.get("quality") or {}).get("quality") or {}
    qid, source = q.get("id"), str(q.get("source") or "").lower()
    name, title = str(q.get("name") or ""), str(release.get("title") or "")
    if (
        type(qid) is not int
        or qid in BAD_QUALITY
        or not name
        or not source
        or source in BAD_SOURCE
    ):
        return False
    if BAD_TITLE.search(name) or BAD_TITLE.search(title) or not title:
        return False
    if qid not in allowed_qualities(profile.get("items")):
        return False
    minimum, score = profile.get("minFormatScore"), release.get("customFormatScore")
    if (
        type(minimum) is int
        and minimum != 0
        and (type(score) is not int or score < minimum)
    ):
        return False
    return True


def candidate(movie):
    return (
        movie.get("monitored") is True
        and movie.get("hasFile") is False
        and movie.get("isAvailable") is True
        and type(movie.get("tmdbId")) is int
        and movie["tmdbId"] > 0
        and type(movie.get("id")) is int
        and movie["id"] > 0
    )


def initialize(c):
    c.execute(
        "CREATE TABLE IF NOT EXISTS movie_alert_checks(movie TEXT PRIMARY KEY, checked REAL NOT NULL, next_check REAL NOT NULL)"
    )


def enabled(c):
    row = c.execute("SELECT enabled FROM preferences WHERE kind=?", (KIND,)).fetchone()
    return bool(row and row[0])


def movie_identity(movie):
    return "tmdb:" + str(movie["tmdbId"])


def check_once(state, arr, db, media_name, now=None):
    """At most one due title per pass. Off means no Radarr requests at all."""
    now = time.time() if now is None else now
    with db(state) as c:
        initialize(c)
        if not enabled(c):
            return
        checks = {
            r[0]: (r[1], r[2])
            for r in c.execute(
                "SELECT movie,checked,next_check FROM movie_alert_checks"
            )
        }
        excluded = {
            r[0]
            for r in c.execute(
                "SELECT ident FROM events WHERE source=? AND status IN ('sent','pending')",
                (SOURCE,),
            )
        }
    movies = arr("radarr", "movie")
    if not isinstance(movies, list):
        raise ValueError("Invalid movie list")
    due = [
        m
        for m in movies
        if candidate(m)
        and movie_identity(m) not in excluded
        and checks.get(movie_identity(m), (0, 0))[1] <= now
    ]
    if not due:
        return
    # Prefer never-checked/new movies, otherwise the least recently checked.
    movie = min(due, key=lambda m: (checks.get(movie_identity(m), (0, 0))[0], m["id"]))
    ident = movie_identity(movie)
    try:
        profile_id = movie.get("qualityProfileId")
        if type(profile_id) is not int or profile_id <= 0:
            raise ValueError("No quality profile")
        profile = arr("radarr", "qualityprofile/" + str(profile_id))
        if not isinstance(profile, dict) or not profile.get("items"):
            raise ValueError("No quality profile items")
        # This GET performs Radarr's normal interactive lookup, no grab or POST.
        with db(state) as c:
            if not enabled(c):
                return
        rows = arr("radarr", "release", params={"movieId": movie["id"]}, timeout=90)
        if not isinstance(rows, list):
            raise ValueError("Invalid releases")
        found = next((r for r in rows if eligible(r, profile)), None)
    except Exception:
        with db(state) as c:
            c.execute(
                "INSERT OR REPLACE INTO movie_alert_checks VALUES (?,?,?)",
                (ident, now, now + RETRY),
            )
        logging.warning("Movie availability lookup unavailable")
        return
    if found:
        # Reconfirm it hasn't become unmonitored/imported during slow lookup or changed profile.
        try:
            current = arr("radarr", "movie/" + str(movie["id"]))
            if (
                not candidate(current)
                or current.get("tmdbId") != movie["tmdbId"]
                or current.get("qualityProfileId") != profile_id
            ):
                found = None
        except Exception:
            with db(state) as c:
                c.execute(
                    "INSERT OR REPLACE INTO movie_alert_checks VALUES (?,?,?)",
                    (ident, now, now + RETRY),
                )
            return
    with db(state) as c:
        c.execute("BEGIN IMMEDIATE")
        if not enabled(c):
            return
        c.execute(
            "INSERT OR REPLACE INTO movie_alert_checks VALUES (?,?,?)",
            (ident, now, now + RECHECK),
        )
        if found:
            quality = found["quality"]["quality"]["name"]
            body = media_name(movie, "Movie") + " · " + quality
            c.execute(
                """INSERT INTO events VALUES (?,?,?,?,?,?)
                ON CONFLICT(source,ident) DO UPDATE SET ts=excluded.ts,title=excluded.title,body=excluded.body,status='pending'
                WHERE events.status='disabled'""",
                (SOURCE, ident, now, "Release Available", body, "pending"),
            )


def worker(state, arr, db, media_name, configured):
    while True:
        try:
            if configured():
                check_once(state, arr, db, media_name)
        except Exception:
            logging.warning("Movie availability checks unavailable")
        time.sleep(INTERVAL)
