#!/usr/bin/env python3
"""Private local control plane; no generic proxy and no credentials in responses."""
import os, sys, pathlib, json, re, xml.etree.ElementTree as ET, sqlite3, hashlib, secrets, time, ipaddress, logging, mimetypes
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from http.cookies import SimpleCookie
from urllib.parse import urlsplit, parse_qs
from datetime import datetime, timezone, timedelta
from concurrent.futures import ThreadPoolExecutor
import requests
import gzip
from functools import lru_cache
import threading
import notifications
import activity_feed
import media_statistics
import storage_explorer
import library_collections
import discover
import trailers
import related_series
import manual_imports
import runtime_config as config
import onboarding

ROOT = pathlib.Path(__file__).resolve().parent
INSTALL = config.installation()
HOST = INSTALL["host"]
PORT = int(INSTALL["port"])
NET = ipaddress.ip_network(INSTALL["network"])
TAIL_HOST = INSTALL["tail_host"]
TAIL_NET = ipaddress.ip_network(INSTALL["tail_network"])
DIST = ROOT / "dist"
STATE = config.STATE
ARR = {"sonarr": (None, None, "series"), "radarr": (None, None, "movie")}


def arr_key(name):
    return config.key(name)


def sab_key():
    return config.key("sabnzbd")


def checked(response):
    if not response.ok:
        raise RuntimeError("Upstream service returned " + str(response.status_code))
    return response.json()


def arr(name, path, method="GET", body=None, params=None, timeout=8):
    url = config.service_url(name) + "/api/v3/" + path
    response = requests.request(
        method,
        url,
        headers={"X-Api-Key": arr_key(name)},
        json=body,
        params=params,
        timeout=timeout,
        allow_redirects=False,
    )
    # Both Arr DELETE controllers may return a successful empty body.
    if (
        method == "DELETE"
        and 200 <= response.status_code < 300
        and not response.content.strip()
    ):
        return {"ok": True}
    return checked(response)


def sab(mode, **params):
    return checked(
        requests.get(
            config.service_url("sabnzbd") + "/api",
            params={"apikey": sab_key(), "mode": mode, "output": "json", **params},
            timeout=8,
            allow_redirects=False,
        )
    )


def take(x, *keys):
    return {k: x.get(k) for k in keys}


def poster_version(row):
    # Upstream URLs may contain private hostnames or credentials; never expose them.
    # The digest changes when a poster URL/revision or the upstream sync changes.
    poster = next(
        (
            image
            for image in row.get("images", []) or []
            if isinstance(image, dict)
            and str(image.get("coverType", "")).lower() == "poster"
        ),
        {},
    )
    fields = (poster.get("url"), poster.get("remoteUrl"), row.get("lastInfoSync"))
    if not any(fields):
        return None
    return hashlib.sha256(json.dumps(fields, default=str).encode()).hexdigest()[:16]


def library_row(x, name):
    y = take(
        x,
        "id",
        "title",
        "year",
        "status",
        "monitored",
        "hasFile",
        "isAvailable",
        "nextAiring",
        "sizeOnDisk",
        "runtime",
        "titleSlug",
        "added",
        "overview",
        "genres",
        "qualityProfileId",
        "tvdbId",
        "tmdbId",
    )
    y["posterVersion"] = poster_version(x)
    s = x.get("statistics") or {}
    y["stats"] = take(
        s,
        "episodeCount",
        "episodeFileCount",
        "totalEpisodeCount",
        "percentOfEpisodes",
        "sizeOnDisk",
    )
    if name == "radarr":
        certification = x.get("certification")
        if isinstance(certification, str) and certification.strip() and len(certification.strip()) <= 24:
            y["certification"] = certification.strip()
        ratings = x.get("ratings") or {}
        if isinstance(ratings, dict):
            for key, label in (("imdb", "IMDb"), ("tmdb", "TMDB"), ("trakt", "Trakt")):
                entry = ratings.get(key)
                if not isinstance(entry, dict):
                    continue
                score = entry.get("value")
                votes = entry.get("votes")
                if type(score) in (int, float) and 0 < score <= 10 and type(votes) is int and votes > 0:
                    y["movieRating"] = {"source": label, "value": round(score, 1)}
                    break
    if name == "radarr" and x.get("hasFile"):
        quality = ((x.get("movieFile") or {}).get("quality") or {}).get("quality") or {}
        resolution = quality.get("resolution")
        y["fileResolution"] = (
            resolution if type(resolution) is int and resolution > 0 else None
        )
        y["fileQuality"] = quality.get("name")
    return y


def arr_queue_params(name):
    unknown = (
        "includeUnknownSeriesItems" if name == "sonarr" else "includeUnknownMovieItems"
    )
    return {"page": 1, "pageSize": 100, unknown: "true"}


def serialize_arr_queue(queue):
    records = [
        take(
            x,
            "id",
            "title",
            "status",
            "trackedDownloadStatus",
            "trackedDownloadState",
            "size",
            "sizeleft",
            "timeleft",
            "estimatedCompletionTime",
            "downloadClient",
            "seriesId",
            "movieId",
            "episodeId",
            "downloadId",
        )
        for x in queue.get("records", [])
    ]
    return {"queue": records, "queueCount": queue.get("totalRecords", len(records))}


def arr_queue_state(name):
    # Only live download information, without refetching the whole media library.
    try:
        queue = arr(name, "queue", params=arr_queue_params(name))
        return {"online": True, **serialize_arr_queue(queue)}
    except Exception:
        return {"online": False, "queue": [], "queueCount": 0}


def arr_queues():
    with ThreadPoolExecutor(max_workers=2) as pool:
        requests_by_service = {name: pool.submit(arr_queue_state, name) for name in ARR}
        return {name: result.result() for name, result in requests_by_service.items()}


def arr_state(name):
    try:
        typ = ARR[name][2]
        with ThreadPoolExecutor(max_workers=4) as pool:
            a = pool.submit(arr, name, "system/status")
            b = pool.submit(arr, name, "queue", params=arr_queue_params(name))
            c = pool.submit(arr, name, typ)
            d = pool.submit(arr, name, "health")
            status = a.result()
            queue = b.result()
            library = c.result()
            health = d.result()
        return {
            "online": True,
            "version": status.get("version"),
            "name": status.get("instanceName") or name.title(),
            **serialize_arr_queue(queue),
            "library": [library_row(x, name) for x in library],
            "health": [take(x, "type", "message") for x in health],
        }
    except Exception:
        return {
            "online": False,
            "queue": [],
            "queueCount": 0,
            "library": [],
            "health": [],
            "error": "Service unavailable",
        }


def sab_queue():
    q = sab("queue", limit=100)["queue"]
    return {
        "online": True,
        **take(
            q,
            "version",
            "paused",
            "pause_int",
            "status",
            "speed",
            "kbpersec",
            "sizeleft",
            "size",
            "mbleft",
            "mb",
            "timeleft",
            "diskspace1",
            "diskspacetotal1",
            "speedlimit",
            "noofslots_total",
        ),
        "queue": [
            take(
                x,
                "nzo_id",
                "filename",
                "status",
                "cat",
                "size",
                "sizeleft",
                "percentage",
                "timeleft",
                "priority",
                "mb",
                "mbleft",
            )
            for x in q.get("slots", [])
        ],
        "queueChecked": time.time(),
    }


def sab_state():
    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            a = pool.submit(sab, "queue", limit=100)
            b = pool.submit(sab, "history", limit=30)
            q = a.result()["queue"]
            h = b.result()["history"]
        return {
            "online": True,
            **take(
                q,
                "version",
                "paused",
                "pause_int",
                "status",
                "speed",
                "kbpersec",
                "sizeleft",
                "size",
                "mbleft",
                "mb",
                "timeleft",
                "diskspace1",
                "diskspacetotal1",
                "speedlimit",
                "noofslots_total",
            ),
            "queue": [
                take(
                    x,
                    "nzo_id",
                    "filename",
                    "status",
                    "cat",
                    "size",
                    "sizeleft",
                    "percentage",
                    "timeleft",
                    "priority",
                    "mb",
                    "mbleft",
                )
                for x in q.get("slots", [])
            ],
            "history": [
                take(
                    x,
                    "nzo_id",
                    "name",
                    "status",
                    "category",
                    "size",
                    "completed",
                    "fail_message",
                    "download_time",
                )
                for x in h.get("slots", [])
            ],
        }
    except Exception:
        return {
            "online": False,
            "queue": [],
            "history": [],
            "error": "Service unavailable",
        }


def snapshot():
    with ThreadPoolExecutor(max_workers=3) as pool:
        a = pool.submit(arr_state, "sonarr")
        b = pool.submit(arr_state, "radarr")
        c = pool.submit(sab_state)
        return {
            **{
                name: {
                    **result,
                    "url": config.service_url(name),
                    "configured": config.configured(name),
                }
                for name, result in [
                    ("sonarr", a.result()),
                    ("radarr", b.result()),
                    ("sabnzbd", c.result()),
                ]
            },
            "checked": time.time(),
        }


def session_db():
    STATE.mkdir(mode=0o700, exist_ok=True)
    db = sqlite3.connect(STATE / "sessions.sqlite3", timeout=5)
    db.execute(
        "CREATE TABLE IF NOT EXISTS sessions(digest TEXT PRIMARY KEY, created INTEGER NOT NULL)"
    )
    os.chmod(STATE / "sessions.sqlite3", 0o600)
    return db


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def valid_token(token):
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}", token or ""):
        return False
    with session_db() as db:
        return bool(
            db.execute(
                "SELECT 1 FROM sessions WHERE digest=?", (digest(token),)
            ).fetchone()
        )


def new_token():
    tok = secrets.token_urlsafe(32)
    with session_db() as db:
        db.execute("INSERT INTO sessions VALUES (?,?)", (digest(tok), int(time.time())))
    return tok


def delete_token(tok):
    if tok:
        with session_db() as db:
            db.execute("DELETE FROM sessions WHERE digest=?", (digest(tok),))


def auth(user, password):
    try:
        import hmac

        rec = json.loads((STATE / "admin.json").read_text())
        actual = hashlib.scrypt(
            password.encode(),
            salt=bytes.fromhex(rec["salt"]),
            n=32768,
            r=8,
            p=1,
            maxmem=64 * 1024 * 1024,
        )
        return hmac.compare_digest(user, rec["username"]) and hmac.compare_digest(
            actual, bytes.fromhex(rec["password_hash"])
        )
    except Exception:
        return False


def file_info(x):
    return {
        **take(x, "id", "size", "dateAdded", "relativePath"),
        "quality": (x.get("quality") or {}).get("quality", {}).get("name"),
        "media": take(
            x.get("mediaInfo") or {},
            "resolution",
            "videoCodec",
            "audioCodec",
            "audioChannels",
        ),
    }


def media_detail(service, ident):
    typ = ARR[service][2]
    row = arr(service, f"{typ}/{ident}")
    profiles = arr(service, "qualityprofile")
    out = {
        **library_row(row, service),
        "profile": next(
            (p["name"] for p in profiles if p["id"] == row.get("qualityProfileId")), ""
        ),
        "path": row.get("path"),
        "network": row.get("network"),
        "studio": row.get("studio"),
    }
    if service == "sonarr":
        out["profiles"] = [take(p, "id", "name") for p in profiles]
        eps = arr(service, "episode", params={"seriesId": ident})
        files = {
            x["id"]: file_info(x)
            for x in arr(service, "episodefile", params={"seriesId": ident})
        }
        out["episodes"] = [
            {
                **take(
                    x,
                    "id",
                    "seasonNumber",
                    "episodeNumber",
                    "title",
                    "overview",
                    "airDate",
                    "hasFile",
                    "monitored",
                ),
                "file": files.get(x.get("episodeFileId")),
            }
            for x in eps
        ]
    else:
        out["files"] = [
            file_info(x) for x in arr(service, "moviefile", params={"movieId": ident})
        ]
    return out


def episode_feed(page=1):
    if type(page) is not int or page < 1:
        raise ValueError("Invalid page")
    h = arr(
        "sonarr",
        "history",
        params={
            "page": page,
            "pageSize": 30,
            "sortKey": "date",
            "sortDirection": "descending",
            "eventType": 3,
            "includeSeries": "true",
            "includeEpisode": "true",
        },
    )
    records = []
    for x in h.get("records", []):
        if x.get("eventType") != "downloadFolderImported":
            continue
        e = x.get("episode") or {}
        sr = x.get("series") or {}
        if not sr.get("id") or not e.get("id"):
            continue
        records.append(
            {
                "id": x["id"],
                "imported": x.get("date"),
                "quality": (x.get("quality") or {}).get("quality", {}).get("name"),
                "episode": take(
                    e,
                    "id",
                    "title",
                    "seasonNumber",
                    "episodeNumber",
                    "hasFile",
                    "airDate",
                ),
                "series": library_row(sr, "sonarr"),
            }
        )
    return {"records": records, "total": h.get("totalRecords", 0), "pageSize": 30}


def upcoming(days=30):
    if days not in (7, 30, 90):
        raise ValueError("Invalid time period")
    today = datetime.now(timezone.utc).date()
    xs = arr(
        "sonarr",
        "calendar",
        params={
            "start": today.isoformat(),
            "end": (today + timedelta(days=days)).isoformat(),
            "unmonitored": "true",
            "includeSeries": "true",
        },
    )
    return {
        "records": [
            {
                "id": x["id"],
                "airDate": x.get("airDate"),
                "airDateUtc": x.get("airDateUtc"),
                "episode": take(
                    x,
                    "id",
                    "title",
                    "seasonNumber",
                    "episodeNumber",
                    "hasFile",
                    "monitored",
                ),
                "series": library_row(x["series"], "sonarr"),
            }
            for x in xs
            if x.get("series", {}).get("id")
        ]
    }


def indexers():
    return {
        service: [
            take(
                x,
                "id",
                "name",
                "protocol",
                "enableRss",
                "enableAutomaticSearch",
                "enableInteractiveSearch",
                "priority",
                "implementation",
            )
            for x in arr(service, "indexer")
        ]
        for service in ARR
    }


def add_options(service):
    if service not in ARR:
        raise ValueError("Invalid service")
    folders = arr(service, "rootfolder")
    profiles = arr(service, "qualityprofile")
    return {
        "folders": [
            take(x, "id", "path", "accessible")
            for x in folders
            if x.get("accessible") is not False
        ],
        "profiles": [take(x, "id", "name") for x in profiles],
    }


def media_lookup(service, term):
    if (
        service not in ARR
        or not isinstance(term, str)
        or not 1 <= len(term.strip()) <= 180
    ):
        raise ValueError("Enter a title")
    typ = ARR[service][2]
    key = "tvdbId" if service == "sonarr" else "tmdbId"
    results = arr(service, typ + "/lookup", params={"term": term.strip()})
    existing = {x[key] for x in arr(service, typ) if x.get(key)}
    return {
        "results": [
            {
                **take(
                    x,
                    "title",
                    "year",
                    "overview",
                    "status",
                    "genres",
                    key,
                    "runtime",
                    "network",
                    "studio",
                ),
                "existing": x.get(key) in existing,
            }
            for x in results
            if type(x.get(key)) is int and x[key] > 0
        ]
    }


def add_media(service, d):
    if service not in ARR:
        raise ValueError("Invalid service")
    typ = ARR[service][2]
    key = "tvdbId" if service == "sonarr" else "tmdbId"
    ident = d.get("externalId")
    if type(ident) is not int or ident <= 0:
        raise ValueError("Invalid title")
    opts = add_options(service)
    root = d.get("rootFolderPath")
    profile = d.get("qualityProfileId")
    monitored = d.get("monitored")
    if (
        root not in {x["path"] for x in opts["folders"]}
        or profile not in {x["id"] for x in opts["profiles"]}
        or type(profile) is not int
        or type(monitored) is not bool
    ):
        raise ValueError("Invalid library settings")
    if any(x.get(key) == ident for x in arr(service, typ)):
        raise ValueError("Already in your library")
    candidates = arr(
        service,
        typ + "/lookup",
        params={"term": ("tvdb:" if service == "sonarr" else "tmdb:") + str(ident)},
    )
    row = next((x for x in candidates if x.get(key) == ident), None)
    if not row:
        raise ValueError("Title not found")
    row = {
        k: v
        for k, v in row.items()
        if k
        not in (
            "id",
            "path",
            "folder",
            "movieFileId",
            "statistics",
            "added",
            "movieFile",
        )
    }
    row.update(rootFolderPath=root, qualityProfileId=profile, monitored=monitored)
    if service == "sonarr":
        row.update(
            seasonFolder=True,
            seriesType=d.get("seriesType", "standard"),
            addOptions={
                "monitor": "all" if monitored else "none",
                "searchForMissingEpisodes": False,
                "searchForCutoffUnmetEpisodes": False,
            },
        )
        if row["seriesType"] not in ("standard", "daily", "anime"):
            raise ValueError("Invalid series type")
        for season in row.get("seasons", []):
            season["monitored"] = bool(monitored and season.get("seasonNumber", 0) > 0)
    else:
        availability = d.get("minimumAvailability", "released")
        if availability not in ("announced", "inCinemas", "released"):
            raise ValueError("Invalid availability")
        row.update(
            minimumAvailability=availability, addOptions={"searchForMovie": False}
        )
    created = arr(service, typ, method="POST", body=row)
    return {"id": created.get("id"), "title": created.get("title")}


RELEASE_CACHE = {}
RELEASE_LOCK = threading.Lock()


def release_search(service, d, token):
    if service not in ARR:
        raise ValueError("Invalid service")
    kind = d.get("kind")
    ident = d.get("id")
    if type(ident) is not int or ident <= 0:
        raise ValueError("Invalid media ID")
    if service == "radarr" and kind == "movie":
        arr(service, f"movie/{ident}")
        params = {"movieId": ident}
    elif service == "sonarr" and kind == "episode":
        arr(service, f"episode/{ident}")
        params = {"episodeId": ident}
    elif service == "sonarr" and kind == "season":
        num = d.get("season")
        if type(num) is not int or num < 0:
            raise ValueError("Invalid season")
        row = arr(service, f"series/{ident}")
        if num not in {x.get("seasonNumber") for x in row.get("seasons", [])}:
            raise ValueError("Unknown season")
        params = {"seriesId": ident, "seasonNumber": num}
    else:
        raise ValueError("Invalid search")
    # Native interactive search returns candidates only. No command or grab is invoked.
    rows = arr(service, "release", params=params, timeout=180)
    out = []
    now = time.time()
    with RELEASE_LOCK:
        for k, v in list(RELEASE_CACHE.items()):
            if v["expires"] <= now:
                del RELEASE_CACHE[k]
        for x in rows:
            guid = x.get("guid")
            idx = x.get("indexerId")
            if not isinstance(guid, str) or not guid or type(idx) is not int:
                continue
            allowed = bool(x.get("downloadAllowed", True))
            key = secrets.token_urlsafe(24)
            RELEASE_CACHE[key] = {
                "owner": digest(token),
                "service": service,
                "guid": guid,
                "indexerId": idx,
                "expires": now + 1800,
                "allowed": allowed,
            }
            out.append(
                {
                    **take(
                        x,
                        "title",
                        "indexer",
                        "size",
                        "age",
                        "ageHours",
                        "ageMinutes",
                        "protocol",
                        "seeders",
                        "approved",
                        "rejected",
                        "temporarilyRejected",
                        "rejections",
                        "customFormatScore",
                    ),
                    "quality": (x.get("quality") or {}).get("quality", {}).get("name"),
                    "resolution": (x.get("quality") or {})
                    .get("quality", {})
                    .get("resolution"),
                    "videoCodec": (
                        x.get("videoCodec")
                        if isinstance(x.get("videoCodec"), str)
                        else (
                            (x.get("mediaInfo") or {}).get("videoCodec")
                            if isinstance(x.get("mediaInfo"), dict)
                            and isinstance(
                                (x.get("mediaInfo") or {}).get("videoCodec"), str
                            )
                            else None
                        )
                    ),
                    "languages": [
                        z.get("name")
                        for z in (x.get("languages") or [])
                        if isinstance(z, dict)
                    ],
                    "allowed": allowed,
                    "selection": key,
                }
            )
    return {"results": out}


def release_grab(d, token):
    key = d.get("selection")
    if not isinstance(key, str):
        raise ValueError("Invalid selection")
    with RELEASE_LOCK:
        r = RELEASE_CACHE.get(key)
        if not r or r["owner"] != digest(token) or r["expires"] <= time.time():
            raise ValueError("Search again: release is no longer available")
        if not r["allowed"]:
            raise ValueError("This release is not available to download")
        # Consume the selection before posting, so a double-click cannot queue twice.
        RELEASE_CACHE.pop(key)
    return arr(
        r["service"],
        "release",
        method="POST",
        body={"guid": r["guid"], "indexerId": r["indexerId"], "shouldOverride": False},
        timeout=60,
    )


SEARCH_COMMANDS = {
    "sonarr": {"SeriesSearch", "SeasonSearch", "EpisodeSearch"},
    "radarr": {"MoviesSearch"},
}


def search_command_status(service, row):
    """Return only safe command status, not raw upstream messages or payloads."""
    if not isinstance(row, dict) or row.get("name") not in SEARCH_COMMANDS.get(
        service, set()
    ):
        raise ValueError("Not a search command")
    status = str(row.get("status", "")).lower()
    result = str(row.get("result", "")).lower()
    if status in ("failed", "aborted", "cancelled", "canceled") or result == "failed":
        phase = "failed"
    elif status == "completed":
        phase = "completed"
    elif status in ("started", "running"):
        phase = "searching"
    elif status in ("queued", "pending"):
        phase = "queued"
    else:
        phase = "unknown"
    count = None
    if phase == "completed":
        match = re.search(
            r"\b(\d+) reports? (?:downloaded|grabbed)\b",
            str(row.get("message") or ""),
            re.I,
        )
        if match:
            count = int(match.group(1))
    ident = row.get("id")
    if type(ident) is not int or ident <= 0:
        raise ValueError("Invalid command ID")
    return {"id": ident, "phase": phase, "reports": count}


def action(d):
    service = d.get("service")
    op = d.get("action")
    if service == "sabnzbd":
        if op in ("pause", "resume"):
            return sab(op)
        if op == "pause-30":
            # Schedule through SAB itself; never replace an existing pause.
            if sab("queue", limit=1)["queue"].get("paused"):
                return {"status": False}
            return sab("config", name="set_pause", value=30)
        if op in ("clear-failed", "clear-completed"):
            return sab("history", name="delete", value=op.split("-")[1], del_files=0)
        if op in ("retry-history", "remove-history", "remove-job"):
            ident = d.get("id")
            assert isinstance(ident, str) and re.fullmatch(
                r"(?:SABnzbd_nzo_[A-Za-z0-9_-]{1,100}|[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})",
                ident,
            )
            if op == "retry-history":
                return sab("retry", value=ident)
            if op == "remove-history":
                return sab("history", name="delete", value=ident, del_files=0)
            return sab("queue", name="delete", value=ident, del_files=0)
        if op in ("move-job", "priority-job"):
            ident = d.get("id")
            valid = lambda s: isinstance(s, str) and re.fullmatch(
                r"(?:SABnzbd_nzo_[A-Za-z0-9_-]{1,100}|[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})",
                s,
            )
            assert valid(ident)
            if op == "priority-job":
                priority = d.get("priority")
                assert type(priority) is int and priority in (-100, -1, 0, 1, 2)
                r = sab("queue", name="priority", value=ident, value2=priority)
                if not isinstance(r, dict) or r.get("position") == -1:
                    return {"status": False}
                return r
            target = d.get("target")
            placement = d.get("placement")
            assert (
                valid(target) and target != ident and placement in ("before", "after")
            )
            ids = [
                row.get("nzo_id")
                for row in sab("queue", limit=100)["queue"].get("slots", [])
            ]
            if ident not in ids or target not in ids:
                return {"status": False}
            remaining = [i for i in ids if i != ident]
            position = remaining.index(target) + (placement == "after")
            if position == ids.index(ident):
                return {"status": True}
            r = sab("switch", value=ident, value2=position)
            if (
                not isinstance(r, dict)
                or ("result" not in r and r.get("status") is not True)
                or (
                    isinstance(r.get("result"), dict)
                    and r["result"].get("position") == -1
                )
            ):
                return {"status": False}
            return r
        if op in ("pause-job", "resume-job"):
            ident = d.get("id")
            assert isinstance(ident, str) and re.fullmatch(
                r"(?:SABnzbd_nzo_[A-Za-z0-9_-]{1,100}|[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})",
                ident,
            )
            return sab("queue", name=op.split("-")[0], value=ident)
    elif service in ARR:
        ident = d.get("id")
        assert type(ident) is int and ident > 0
        if op == "dismiss-delayed":
            if d.get("confirmed") is not True or not isinstance(d.get("title"), str):
                raise ValueError("Confirm the delayed queue item before removing it")
            queue = arr(service, "queue", params=arr_queue_params(service))
            row = next((r for r in queue.get("records", []) if r.get("id") == ident), None)
            if not row or row.get("title") != d["title"] or str(row.get("status", "")).lower() != "delay" or row.get("downloadId"):
                raise ValueError("The queue item changed; refresh and check its current status")
            # Dismiss only a pending release, never touch files or the download client.
            arr(service, f"queue/{ident}", method="DELETE", params={
                "removeFromClient": "false", "blocklist": "false",
                "skipRedownload": "true", "changeCategory": "false",
            })
            return {"ok": True}
        if op == "set-series-profile":
            profile_id = d.get("qualityProfileId")
            expected = d.get("expectedQualityProfileId")
            external_id = d.get("externalId")
            if service != "sonarr" or any(
                type(v) is not int or v <= 0 for v in (profile_id, expected, external_id)
            ):
                raise ValueError("Choose a valid series quality profile")
            row = arr(service, f"series/{ident}")
            if row.get("id") != ident or row.get("tvdbId") != external_id:
                raise ValueError("Series changed; reopen it before editing")
            if row.get("qualityProfileId") != expected:
                raise ValueError("Quality profile changed; refresh the series and try again")
            profiles = arr(service, "qualityprofile")
            profile = next((p for p in profiles if p.get("id") == profile_id), None)
            if not profile or not isinstance(profile.get("name"), str):
                raise ValueError("That quality profile is no longer available")
            if profile_id != expected:
                # Preserve all current series settings and never request a search.
                arr(service, f"series/{ident}", method="PUT",
                    body={**row, "qualityProfileId": profile_id})
                saved = arr(service, f"series/{ident}")
                if (saved.get("id") != ident or saved.get("tvdbId") != external_id
                        or saved.get("qualityProfileId") != profile_id):
                    raise RuntimeError("Sonarr did not confirm the quality profile change")
            return {"ok": True, "qualityProfileId": profile_id, "profile": profile["name"]}
        if op == "delete-episode-file":
            series_id, file_id = d.get("seriesId"), d.get("fileId")
            if (
                service != "sonarr"
                or d.get("confirmed") is not True
                or type(series_id) is not int or series_id <= 0
                or type(file_id) is not int or file_id <= 0
            ):
                raise ValueError("Confirm a specific episode file first")
            episode = arr(service, f"episode/{ident}")
            if (
                episode.get("id") != ident
                or episode.get("seriesId") != series_id
                or episode.get("episodeFileId") != file_id
                or episode.get("hasFile") is not True
            ):
                raise ValueError("The episode file changed; refresh the series")
            # A single file may contain multiple episodes. Never delete an
            # additional episode through a single-episode action.
            episodes = arr(service, "episode", params={"seriesId": series_id})
            linked = [e for e in episodes if e.get("episodeFileId") == file_id]
            if len(linked) != 1 or linked[0].get("id") != ident:
                raise ValueError("This file is shared by multiple episodes or changed; manage it in Sonarr")
            arr(service, f"episodefile/{file_id}", method="DELETE", timeout=60)
            return {"ok": True}
        if op == "auto-search":
            kind = d.get("kind")
            if service == "radarr" and kind == "movie":
                arr(service, f"movie/{ident}")
                body = {"name": "MoviesSearch", "movieIds": [ident]}
            elif service == "sonarr" and kind == "episode":
                arr(service, f"episode/{ident}")
                body = {"name": "EpisodeSearch", "episodeIds": [ident]}
            elif service == "sonarr" and kind in ("series", "season"):
                row = arr(service, f"series/{ident}")
                if kind == "season":
                    season = d.get("season")
                    assert (
                        type(season) is int
                        and season >= 0
                        and season
                        in {x.get("seasonNumber") for x in row.get("seasons", [])}
                    )
                    body = {
                        "name": "SeasonSearch",
                        "seriesId": ident,
                        "seasonNumber": season,
                    }
                else:
                    body = {"name": "SeriesSearch", "seriesId": ident}
            else:
                raise ValueError("Invalid search target")
            return arr(service, "command", method="POST", body=body)
        typ = ARR[service][2]
        if op == "remove-media":
            delete_files = d.get("deleteFiles")
            external_id = d.get("externalId")
            if (
                type(delete_files) is not bool
                or d.get("confirmed") is not True
                or type(external_id) is not int
                or external_id <= 0
            ):
                raise ValueError(
                    "Removal needs an explicit file choice and confirmation"
                )
            row = arr(service, f"{typ}/{ident}")
            key = "tvdbId" if service == "sonarr" else "tmdbId"
            if row.get("id") != ident or row.get(key) != external_id:
                raise ValueError("Title has changed; reopen it before removing")
            exclusion = (
                "addImportListExclusion"
                if service == "sonarr"
                else "addImportExclusion"
            )
            arr(
                service,
                f"{typ}/{ident}",
                method="DELETE",
                params={
                    "deleteFiles": "true" if delete_files else "false",
                    exclusion: "false",
                },
                timeout=60,
            )
            return {"ok": True}
        row = arr(service, f"{typ}/{ident}")
        if op == "monitor":
            val = d.get("monitored")
            assert type(val) is bool
            if row.get("monitored") == val:
                return {"ok": True}
            row["monitored"] = val
            arr(service, f"{typ}/{ident}", method="PUT", body=row)
            return {"ok": True}
        if op == "refresh":
            return arr(
                service,
                "command",
                method="POST",
                body={
                    "name": "RefreshSeries" if service == "sonarr" else "RefreshMovie",
                    ("seriesId" if service == "sonarr" else "movieId"): ident,
                },
            )
    raise ValueError("Invalid action")


# Only Vite's content-fingerprinted static files are immutable. HTML and API
# responses must remain uncached, except explicitly authenticated artwork.
STATIC_FINGERPRINT = re.compile(
    r"[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8,}\.(?:js|mjs|css|woff2?)$"
)
POSTER_CACHE_CONTROL = "private, max-age=60, must-revalidate"


def accepts_gzip(header):
    """Honor explicit gzip and wildcard quality values, including q=0."""
    encodings = {}
    for part in header.split(","):
        coding, *parameters = part.strip().split(";")
        if not coding:
            continue
        quality = 1.0
        for parameter in parameters:
            key, _, value = parameter.strip().partition("=")
            if key.lower() == "q":
                try:
                    quality = float(value.strip())
                    if not 0 <= quality <= 1:
                        quality = 0.0
                except ValueError:
                    quality = 0.0
        encodings[coding.lower()] = quality
    return encodings.get("gzip", encodings.get("*", 0.0)) > 0


@lru_cache(maxsize=8)
def compressed_static(path, mtime_ns, size):
    """Keep only a small bounded cache of generated, non-private assets."""
    return gzip.compress(path.read_bytes(), compresslevel=6, mtime=0)


def etag_matches(header, etag):
    return any(
        tag.strip() == "*" or tag.strip().removeprefix("W/") == etag
        for tag in header.split(",")
    )


class Handler(BaseHTTPRequestHandler):
    server_version = "MediaControl"

    def log_message(self, fmt, *args):
        logging.info("%s %s", self.command, urlsplit(self.path).path)

    def allowed(self):
        bound = self.server.server_address[0]
        ip = ipaddress.ip_address(self.client_address[0])
        host = self.headers.get("Host", "")
        if bound == "0.0.0.0" and config.container_mode():
            return config.private_client(ip) and config.private_host(host)
        network = NET if bound == HOST else TAIL_NET if bound == TAIL_HOST else None
        return network is not None and ip in network and host == f"{bound}:{PORT}"

    def valid_origin(self):
        host = self.headers.get("Host", "")
        origin = self.headers.get("Origin", "")
        return origin == f"http://{host}" or (
            config.container_mode() and origin == f"https://{host}"
        )

    def token(self):
        try:
            c = SimpleCookie(self.headers.get("Cookie", ""))
            return c["media_control"].value if "media_control" in c else ""
        except Exception:
            return ""

    def send(
        self,
        status,
        body,
        ctype="application/json",
        cookie=None,
        *,
        cache_control="no-store",
        vary=None,
        content_encoding=None,
        etag=None,
    ):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        if status != 304:
            self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache_control)
        if vary:
            self.send_header("Vary", vary)
        if content_encoding:
            self.send_header("Content-Encoding", content_encoding)
        if etag:
            self.send_header("ETag", etag)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://static.tvmaze.com https://image.tmdb.org; connect-src 'self'; object-src 'none'; frame-src https://www.youtube-nocookie.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
        )
        if cookie is not None:
            self.send_header(
                "Set-Cookie",
                "media_control="
                + cookie
                + "; Path=/; HttpOnly; SameSite=Strict; Max-Age="
                + ("34560000" if cookie else "0"),
            )
        self.end_headers()
        if self.command != "HEAD" and status != 304:
            self.wfile.write(body)

    def poster(self, body, ctype):
        # This helper is called only after the existing API session/onboarding
        # checks. Keep cache variants separate for different session cookies,
        # and revalidate changed artwork against its actual bytes.
        etag = '"' + hashlib.sha256(body).hexdigest() + '"'
        status = (
            304 if etag_matches(self.headers.get("If-None-Match", ""), etag) else 200
        )
        return self.send(
            status,
            b"" if status == 304 else body,
            ctype,
            cache_control=POSTER_CACHE_CONTROL,
            vary="Cookie",
            etag=etag,
        )

    def static(self, file):
        ctype = mimetypes.guess_type(file.name)[0] or "application/octet-stream"
        immutable = file.parent == DIST.resolve() / "assets" and bool(
            STATIC_FINGERPRINT.fullmatch(file.name)
        )
        is_text = file.suffix.lower() in (".js", ".mjs", ".css")
        stat = file.stat()
        compressible = immutable and is_text and 1024 <= stat.st_size <= 2 * 1024 * 1024
        encoding = None
        if compressible and accepts_gzip(self.headers.get("Accept-Encoding", "")):
            data = compressed_static(file, stat.st_mtime_ns, stat.st_size)
            if len(data) < stat.st_size:
                encoding = "gzip"
            else:
                data = file.read_bytes()
        else:
            data = file.read_bytes()
        return self.send(
            200,
            data,
            ctype,
            cache_control=(
                "private, max-age=31536000, immutable" if immutable else "no-store"
            ),
            vary="Accept-Encoding" if compressible else None,
            content_encoding=encoding,
        )

    def js(self, status, data, cookie=None):
        self.send(status, json.dumps(data, ensure_ascii=False).encode(), cookie=cookie)

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        try:
            if not self.allowed():
                return self.js(403, {"error": "Private network access only"})
            path = urlsplit(self.path).path
            if path == "/api/session":
                authenticated = valid_token(self.token())
                return self.js(
                    200,
                    {
                        "authenticated": authenticated,
                        "setupRequired": (
                            onboarding.required() if authenticated else False
                        ),
                    },
                )
            if path.startswith("/api/"):
                tok = self.token()
                if not valid_token(tok):
                    return self.js(401, {"error": "Sign in"})
                if path == "/api/setup/status":
                    return self.js(200, onboarding.status())
                if onboarding.required():
                    return self.js(403, {"error": "Complete setup first"})
                if path == "/api/activity":
                    return self.js(200, activity_feed.recent_activity(STATE, arr, sab))
                if path == "/api/state":
                    return self.js(200, snapshot(), cookie=tok)
                if path == "/api/sab-queue":
                    return self.js(200, sab_queue())
                command = re.fullmatch(
                    r"/api/search-command/(sonarr|radarr)/([1-9][0-9]{0,12})", path
                )
                if command:
                    try:
                        row = arr(command[1], "command/" + command[2])
                        return self.js(200, search_command_status(command[1], row))
                    except ValueError:
                        return self.js(404, {"error": "Search status unavailable"})
                    except RuntimeError as exc:
                        if str(exc) == "Upstream service returned 404":
                            return self.js(
                                200,
                                {
                                    "id": int(command[2]),
                                    "phase": "expired",
                                    "reports": None,
                                },
                            )
                        raise
                if path == "/api/imports/pending":
                    return self.js(200, manual_imports.listing(arr))
                if path == "/api/arr-queues":
                    return self.js(200, arr_queues())
                if path == "/api/notifications":
                    return self.js(200, notifications.settings(STATE))
                if path == "/api/connections":
                    return self.js(200, config.public_settings())
                c = re.fullmatch(r"/api/(sonarr|radarr)/smart-collections", path)
                if c:
                    return self.js(
                        200, library_collections.list_collections(STATE, c[1])
                    )
                c = re.fullmatch(r"/api/(sonarr|radarr)/library-qualities", path)
                if c:
                    return self.js(
                        200, library_collections.file_quality_snapshot(c[1], arr)
                    )
                if path == "/api/storage-explorer":
                    return self.js(200, storage_explorer.storage_snapshot(arr))
                if path == "/api/download-statistics":
                    raw = parse_qs(urlsplit(self.path).query).get("days", ["30"])[0]
                    if raw not in ("7", "30", "90"):
                        return self.js(400, {"error": "Invalid period"})
                    return self.js(
                        200, media_statistics.statistics_snapshot(STATE, int(raw))
                    )
                if path == "/api/discover-settings":
                    return self.js(200, discover.settings(STATE))
                trailer = re.fullmatch(
                    r"/api/trailers/(tv|movie)/(tmdb|tvdb|tvmaze)/([1-9][0-9]*)", path
                )
                if trailer:
                    try:
                        return self.js(
                            200,
                            trailers.lookup(
                                STATE, trailer[1], trailer[2], int(trailer[3])
                            ),
                        )
                    except ValueError as exc:
                        return self.js(400, {"error": str(exc)})
                related = re.fullmatch(r"/api/related-series/(tmdb|tvdb|tvmaze)/([1-9][0-9]*)", path)
                if related:
                    try:
                        return self.js(200, related_series.lookup(STATE, related[1], int(related[2])))
                    except ValueError as exc:
                        return self.js(400, {"error": str(exc)})
                cast = re.fullmatch(r"/api/library-cast/(tv|movie)/([1-9][0-9]*)", path)
                if cast:
                    try:
                        return self.js(
                            200, discover.library_cast(STATE, cast[1], int(cast[2]))
                        )
                    except ValueError as exc:
                        return self.js(400, {"error": str(exc)})
                actor = re.fullmatch(
                    r"/api/discover-actor/(tv|movie|tmdb-tv)/([1-9][0-9]*)", path
                )
                if actor:
                    try:
                        return self.js(
                            200,
                            discover.actor_credits(
                                STATE,
                                actor[1],
                                int(actor[2]),
                                int(
                                    parse_qs(urlsplit(self.path).query).get(
                                        "page", ["1"]
                                    )[0]
                                ),
                                parse_qs(urlsplit(self.path).query).get(
                                    "sort", ["default"]
                                )[0],
                            ),
                        )
                    except ValueError as exc:
                        return self.js(400, {"error": str(exc)})
                m = re.fullmatch(
                    r"/api/discover-preview/(tv|movie|tmdb-tv)/([1-9][0-9]*)", path
                )
                if m:
                    try:
                        return self.js(200, discover.preview(STATE, m[1], int(m[2])))
                    except ValueError as exc:
                        return self.js(400, {"error": str(exc)})
                if path == "/api/discover":
                    try:
                        return self.js(
                            200,
                            discover.discover(
                                STATE, parse_qs(urlsplit(self.path).query)
                            ),
                        )
                    except ValueError as exc:
                        return self.js(400, {"error": str(exc)})
                if path == "/api/indexers":
                    return self.js(200, indexers())
                if path == "/api/whats-next":
                    return self.js(
                        200,
                        episode_feed(
                            int(
                                parse_qs(urlsplit(self.path).query).get("page", ["1"])[
                                    0
                                ]
                            )
                        ),
                    )
                if path == "/api/upcoming":
                    return self.js(
                        200,
                        upcoming(
                            int(
                                parse_qs(urlsplit(self.path).query).get("days", ["30"])[
                                    0
                                ]
                            )
                        ),
                    )
                m = re.fullmatch(r"/api/(sonarr|radarr)/detail/([1-9][0-9]*)", path)
                if m:
                    return self.js(200, media_detail(m[1], int(m[2])))
                m = re.fullmatch(r"/api/(sonarr|radarr)/add-options", path)
                if m:
                    return self.js(200, add_options(m[1]))
                m = re.fullmatch(r"/api/(sonarr|radarr)/poster/([1-9][0-9]*)", path)
                if m:
                    base = config.config_folder(m[1])
                    folder = base / "MediaCover" / m[2] if base is not None else None
                    for filename in ("poster-500.jpg", "poster-250.jpg", "poster.jpg"):
                        if folder is None:
                            break
                        img = folder / filename
                        if img.is_file() and img.resolve().is_relative_to(
                            (base / "MediaCover").resolve()
                        ):
                            return self.poster(img.read_bytes(), "image/jpeg")
                    # The browser-facing /MediaCover route requires a web login.
                    # Use the authenticated API for portable Docker installations.
                    for filename in ("poster-500.jpg", "poster-250.jpg", "poster.jpg"):
                        try:
                            url = (
                                config.service_url(m[1])
                                + f"/api/v3/mediacover/{m[2]}/{filename}"
                            )
                            with requests.get(
                                url,
                                headers={"X-Api-Key": config.key(m[1])},
                                timeout=8,
                                allow_redirects=False,
                                stream=True,
                            ) as response:
                                ctype = response.headers.get("Content-Type", "")
                                if response.status_code != 200 or not ctype.startswith(
                                    "image/"
                                ):
                                    continue
                                body = bytearray()
                                for chunk in response.iter_content(65536):
                                    body.extend(chunk)
                                    if len(body) > 10 * 1024 * 1024:
                                        break
                                if 0 < len(body) <= 10 * 1024 * 1024:
                                    return self.poster(bytes(body), ctype)
                        except (requests.RequestException, ValueError, OSError):
                            continue
                    return self.js(404, {"error": "No poster"})
                return self.js(404, {"error": "Not found"})
            if (
                path == "/"
                or path == "/discover"
                or path
                in (
                    "/sonarr",
                    "/radarr",
                    "/sabnzbd",
                    "/history",
                    "/indexers",
                    "/whats-next",
                    "/settings",
                    "/download-statistics",
                    "/activity",
                    "/about",
                )
            ):
                file = DIST / "index.html"
            elif path.startswith("/assets/"):
                file = (DIST / path.lstrip("/")).resolve()
            else:
                return self.js(404, {"error": "Not found"})
            if not file.is_file() or DIST.resolve() not in file.resolve().parents:
                return self.js(404, {"error": "Not found"})
            self.static(file.resolve())
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception:
            self.js(503, {"error": "Temporarily unavailable"})

    def do_POST(self):
        try:
            if (
                not self.allowed()
                or not self.valid_origin()
                or self.headers.get("Content-Type", "").split(";")[0]
                != "application/json"
            ):
                return self.js(403, {"error": "Invalid request origin"})
            size = int(self.headers.get("Content-Length", "0"))
            assert 0 < size <= 8192
            d = json.loads(self.rfile.read(size))
            assert isinstance(d, dict)
            if self.path == "/api/login":
                user = d.get("username")
                password = d.get("password")
                if (
                    not isinstance(user, str)
                    or not isinstance(password, str)
                    or not 0 < len(user) <= 200
                    or not 0 < len(password) <= 500
                ):
                    return self.js(400, {"error": "Enter your credentials"})
                if not auth(user, password):
                    time.sleep(1)
                    return self.js(401, {"error": "Sign-in failed"})
                delete_token(self.token())
                return self.js(
                    200,
                    {"authenticated": True, "setupRequired": onboarding.required()},
                    cookie=new_token(),
                )
            if self.path == "/api/logout":
                delete_token(self.token())
                return self.js(200, {"authenticated": False}, cookie="")
            if not valid_token(self.token()):
                return self.js(401, {"error": "Sign in"})
            if self.path == "/api/setup/password":
                try:
                    result = onboarding.change_password(d)
                    with session_db() as db:
                        db.execute("DELETE FROM sessions")
                    return self.js(200, result, cookie=new_token())
                except ValueError as exc:
                    return self.js(400, {"error": str(exc)})
            if onboarding.required():
                if onboarding.status()["mustChangePassword"]:
                    return self.js(403, {"error": "Change the initial password first"})
                if self.path == "/api/setup/complete":
                    try:
                        return self.js(
                            200, onboarding.complete(skip=d.get("skip") is True)
                        )
                    except ValueError as exc:
                        return self.js(400, {"error": str(exc)})
                if self.path != "/api/connections":
                    return self.js(403, {"error": "Complete setup first"})
            if self.path == "/api/notifications":
                return self.js(200, notifications.save_settings(STATE, d))
            if self.path == "/api/connections":
                try:
                    return self.js(200, config.update_service(d))
                except ValueError as exc:
                    return self.js(400, {"error": str(exc)})
            if self.path == "/api/ntfy-connection":
                try:
                    return self.js(200, config.update_ntfy(d))
                except ValueError as exc:
                    return self.js(400, {"error": str(exc)})
            if self.path == "/api/discover-settings":
                try:
                    return self.js(200, discover.save(STATE, d))
                except ValueError as exc:
                    return self.js(400, {"error": str(exc)})
            if self.path == "/api/smart-collections":
                try:
                    return self.js(
                        200, library_collections.mutate_collections(STATE, d)
                    )
                except ValueError as exc:
                    return self.js(400, {"error": str(exc)})
            if self.path in ("/api/imports/preview", "/api/imports/submit", "/api/imports/clear"):
                try:
                    handler = {"/api/imports/preview": manual_imports.preview,
                               "/api/imports/submit": manual_imports.submit,
                               "/api/imports/clear": manual_imports.clear}[self.path]
                    return self.js(200, handler(arr, d))
                except ValueError as exc:
                    return self.js(400, {"error": str(exc)})
            if self.path == "/api/release-search":
                return self.js(200, release_search(d.get("service"), d, self.token()))
            if self.path == "/api/release-grab":
                try:
                    release_grab(d, self.token())
                except ValueError as exc:
                    return self.js(400, {"error": str(exc)})
                return self.js(200, {"ok": True})
            if self.path == "/api/lookup":
                return self.js(200, media_lookup(d.get("service"), d.get("term")))
            if self.path == "/api/add":
                try:
                    return self.js(200, add_media(d.get("service"), d))
                except ValueError as exc:
                    return self.js(400, {"error": str(exc)})
            if self.path == "/api/action":
                if d.get("action") == "set-series-profile":
                    try:
                        # Return the confirmed profile fields to the editor.
                        return self.js(200, action(d))
                    except ValueError as exc:
                        return self.js(400, {"error": str(exc)})
                r = action(d)
                if isinstance(r, dict) and r.get("status") is False:
                    return self.js(422, {"error": "Service rejected the action"})
                if (
                    d.get("action") == "auto-search"
                    and d.get("service") in SEARCH_COMMANDS
                ):
                    return self.js(
                        200,
                        {"ok": True, "command": search_command_status(d["service"], r)},
                    )
                return self.js(200, {"ok": True})
            return self.js(404, {"error": "Not found"})
        except (AssertionError, ValueError, KeyError, TypeError):
            return self.js(400, {"error": "Invalid request"})
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception:
            return self.js(502, {"error": "Service could not complete the action"})


if __name__ == "__main__":
    os.umask(0o077)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")
    onboarding.initialize()
    with session_db():
        pass
    notifications.settings(STATE)
    threading.Thread(
        target=notifications.worker, args=(STATE, arr, sab), daemon=True, name="ntfy"
    ).start()
    media_statistics.start(STATE, arr, sab)

    def tail_listener():
        while True:
            try:
                with ThreadingHTTPServer((TAIL_HOST, PORT), Handler) as srv:
                    logging.info("Tailnet listener started")
                    srv.serve_forever()
            except OSError:
                time.sleep(15)

    if TAIL_HOST:
        threading.Thread(target=tail_listener, daemon=True, name="tailnet").start()
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
