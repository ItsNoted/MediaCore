"""Authenticated Media Control library metadata and durable smart collections."""

from concurrent.futures import ThreadPoolExecutor
import json
import os
import sqlite3
import uuid

SERVICES = {"sonarr", "radarr"}
KEYS = ("genre", "year", "quality", "availability")
AVAILABILITY = {"", "has-files", "no-files", "missing-episodes", "complete", "unknown"}


def service_name(service):
    if service not in SERVICES:
        raise ValueError("Unknown library")
    return service


def quality_name(quality):
    if not isinstance(quality, dict):
        return None
    # File resource wraps quality information in another object.
    if isinstance(quality.get("quality"), dict):
        quality = quality["quality"]
    name = quality.get("name")
    return name if isinstance(name, str) and name.strip() else None


def file_quality_snapshot(service, arr):
    service_name(service)

    def profile_map(p):
        return {
            str(x["id"]): x["name"]
            for x in p
            if isinstance(x.get("name"), str) and type(x.get("id")) is int
        }

    with ThreadPoolExecutor(max_workers=4) as pool:
        library = pool.submit(
            arr, service, "series" if service == "sonarr" else "movie"
        )
        profiles = pool.submit(arr, service, "qualityprofile")
        rows = library.result()
        profile_names = profile_map(profiles.result())
        unknown = []
        files = {}

        def sonarr_qualities(row):
            ident = str(row["id"])
            if (row.get("statistics") or {}).get("episodeFileCount") == 0:
                return ident, []
            try:
                items = arr(service, "episodefile", params={"seriesId": row["id"]})
                if not isinstance(items, list):
                    return ident, None
                names = [quality_name(item.get("quality")) for item in items]
                # Do not claim a complete index if all actual files are unreported.
                if any(not name for name in names) or (
                    not items and (row.get("statistics") or {}).get("episodeFileCount")
                ):
                    return ident, None
                return ident, sorted(set(names), key=str.casefold)
            except Exception:
                return ident, None

        if service == "sonarr":
            for ident, result in pool.map(sonarr_qualities, rows):
                if result is None:
                    unknown.append(ident)
                else:
                    files[ident] = result
        else:
            for row in rows:
                ident = str(row["id"])
                stats = row.get("statistics") or {}
                raw = stats.get("movieFileQualities")
                names = [quality_name(q) for q in raw] if isinstance(raw, list) else []
                names = [q for q in names if q]
                local_file = row.get("movieFile") or {}
                name = quality_name(local_file.get("quality"))
                if name:
                    names.append(name)
                if row.get("hasFile") and not names:
                    unknown.append(ident)
                else:
                    files[ident] = sorted(set(names), key=str.casefold)
    return {"profiles": profile_names, "fileQualities": files, "unknown": unknown}


def db(state):
    path = state / "smart-collections.sqlite3"
    conn = sqlite3.connect(path, timeout=5)
    conn.row_factory = sqlite3.Row
    conn.execute(
        "CREATE TABLE IF NOT EXISTS collections (id TEXT PRIMARY KEY, service TEXT NOT NULL, name TEXT NOT NULL, filters TEXT NOT NULL, UNIQUE(service,name COLLATE NOCASE))"
    )
    os.chmod(path, 0o600)
    return conn


def list_collections(state, service):
    service_name(service)
    with db(state) as conn:
        rows = conn.execute(
            "SELECT id,name,filters FROM collections WHERE service=? ORDER BY name COLLATE NOCASE,id",
            (service,),
        ).fetchall()
    return {
        "collections": [
            {
                "id": row["id"],
                "name": row["name"],
                "filters": json.loads(row["filters"]),
            }
            for row in rows
        ]
    }


def validate_filters(value, service):
    if not isinstance(value, dict) or set(value) - set(KEYS):
        raise ValueError("Invalid filters")
    clean = {k: value.get(k, "") for k in KEYS}
    if any(not isinstance(v, str) or len(v) > 120 for v in clean.values()):
        raise ValueError("Invalid filters")
    if clean["year"] and not (
        clean["year"].isdigit() and 1800 <= int(clean["year"]) <= 2200
    ):
        raise ValueError("Invalid year")
    q = clean["quality"]
    if q and not (
        (q.startswith("file:") and len(q) > 5)
        or (q.startswith("profile:") and q[8:].isdigit())
        or q == "unknown"
    ):
        raise ValueError("Invalid quality")
    if clean["availability"] not in AVAILABILITY or (
        service == "radarr"
        and clean["availability"] in {"missing-episodes", "complete"}
    ):
        raise ValueError("Invalid availability")
    if not any(clean.values()):
        raise ValueError("Select at least one filter")
    return clean


def mutate_collections(state, payload):
    service = service_name(payload.get("service"))
    op = payload.get("operation")
    if op == "save":
        name = payload.get("name")
        if not isinstance(name, str) or not 1 <= len(name.strip()) <= 80:
            raise ValueError("Enter a collection name")
        filters = validate_filters(payload.get("filters"), service)
        try:
            with db(state) as conn:
                conn.execute(
                    "INSERT INTO collections(id,service,name,filters) VALUES (?,?,?,?)",
                    (
                        uuid.uuid4().hex,
                        service,
                        name.strip(),
                        json.dumps(filters, ensure_ascii=False),
                    ),
                )
        except sqlite3.IntegrityError:
            raise ValueError("A collection with that name already exists")
    elif op == "remove":
        ident = payload.get("id")
        if not isinstance(ident, str) or len(ident) != 32:
            raise ValueError("Invalid collection")
        with db(state) as conn:
            conn.execute(
                "DELETE FROM collections WHERE service=? AND id=?", (service, ident)
            )
    else:
        raise ValueError("Invalid collection operation")
    return list_collections(state, service)
