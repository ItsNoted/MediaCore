"""Review completed Arr queue entries and import only an exact, conflict-free plan."""
import hashlib
import json
import threading
from collections import Counter

SERVICES = ("sonarr", "radarr")
WAITING = {"importpending", "importblocked"}
LOCK = threading.Lock()
IN_FLIGHT = {}


def positive(value):
    return type(value) is int and value > 0


def queue_groups(arr, service):
    params = {"page": 1, "pageSize": 100,
              "includeUnknownSeriesItems" if service == "sonarr" else "includeUnknownMovieItems": "true"}
    records, seen = [], set()
    while True:
        response = arr(service, "queue", params=params)
        page = response.get("records", [])
        if not isinstance(page, list):
            raise ValueError("Queue response is invalid")
        for row in page:
            if not positive(row.get("id")) or row["id"] in seen:
                raise ValueError("Queue changed while reading it")
            seen.add(row["id"])
            records.append(row)
        if not page or len(records) >= response.get("totalRecords", len(records)):
            break
        params["page"] += 1
    groups = {}
    for row in records:
        if str(row.get("status", "")).lower() != "completed" or str(row.get("trackedDownloadState", "")).lower() not in WAITING:
            continue
        download = row.get("downloadId")
        key = download if isinstance(download, str) and download else "row:" + str(row["id"])
        groups.setdefault(key, []).append(row)
    out = []
    for key, rows in groups.items():
        rows.sort(key=lambda x: x["id"])
        first = rows[0]
        reasons = list(dict.fromkeys(
            str(msg) for r in rows for item in r.get("statusMessages", [])
            for msg in item.get("messages", []) if msg
        ))
        if not reasons:
            reasons = [str(r["errorMessage"]) for r in rows if r.get("errorMessage")]
        state = "Blocked" if any(str(r.get("trackedDownloadState")).lower() == "importblocked" for r in rows) else "Pending"
        cmd = IN_FLIGHT.get((service, key))
        if positive(cmd):
            try:
                command = arr(service, "command/" + str(cmd))
                if str(command.get("status", "")).lower() in ("completed", "failed", "aborted", "cancelled", "canceled"):
                    IN_FLIGHT.pop((service, key), None)
                    cmd = None
            except Exception:
                pass  # Do not allow repeat submission if command state cannot be verified.
        if cmd:
            state = "Import status unknown" if cmd == "uncertain" else "Import submitted"
        out.append({"service": service, "id": first["id"], "title": str(first.get("title") or "Completed download"),
                    "state": state, "entries": len(rows), "reasons": reasons,
                    "_rows": rows, "_download": key, "_command": cmd})
    return sorted(out, key=lambda x: (x["state"] != "Blocked", x["id"]))


def read_groups(arr):
    groups, errors = [], {}
    for service in SERVICES:
        try:
            items = queue_groups(arr, service)
            active_keys = {item["_download"] for item in items}
            for k in list(IN_FLIGHT):
                if k[0] == service and k[1] not in active_keys:
                    IN_FLIGHT.pop(k, None)
            groups.extend(items)
        except Exception:
            errors[service] = "Could not read the import queue"
    return groups, errors


def public(group):
    return {k: v for k, v in group.items() if not k.startswith("_")}


def clear_plan(groups, errors):
    eligible = [] if errors else [
        g for g in groups if not g["_command"] and all(
            r.get("sizeleft") == 0 and isinstance(r.get("downloadId"), str) and r["downloadId"]
            for r in g["_rows"]
        )
    ]
    identities = sorted(
        (g["service"], g["_download"], sorted(r["id"] for r in g["_rows"]))
        for g in eligible
    )
    digest = hashlib.sha256(json.dumps(identities).encode()).hexdigest() if eligible else None
    return eligible, digest


def listing(arr):
    with LOCK:
        groups, errors = read_groups(arr)
        eligible, digest = clear_plan(groups, errors)
        return {"groups": [public(g) for g in groups], "errors": errors,
                "clearCount": len(eligible), "clearEntries": sum(g["entries"] for g in eligible),
                "clearDigest": digest}


def clear(arr, data):
    if data.get("confirmed") is not True or type(data.get("blocklist")) is not bool:
        raise ValueError("Confirm the awaiting-import queue and blocklist choice first")
    with LOCK:
        groups, errors = read_groups(arr)
        eligible, digest = clear_plan(groups, errors)
        if not eligible or data.get("digest") != digest:
            raise ValueError("The awaiting-import queue changed. Refresh and confirm again.")
        failed = []
        for service in SERVICES:
            batch = [g for g in eligible if g["service"] == service]
            if not batch:
                continue
            try:
                # Native Arr bulk removal deduplicates queue rows by tracked download.
                # Keep the download client and files untouched; do not start a new search.
                arr(service, "queue/bulk", method="DELETE", body={"ids": [g["id"] for g in batch]},
                    params={"removeFromClient": "false", "blocklist": str(data["blocklist"]).lower(),
                            "skipRedownload": "true", "changeCategory": "false"}, timeout=20)
            except Exception:
                failed.append(service)
        remaining, errors = read_groups(arr)
        present = {(g["service"], g["_download"]) for g in remaining}
        removed = [g for g in eligible if g["service"] not in errors and (g["service"], g["_download"]) not in present]
        return {"cleared": len(removed), "clearedEntries": sum(g["entries"] for g in removed),
                "unverified": len(eligible)-len(removed), "failed": failed, "errors": errors}


def candidate_file(service, row, download, target, expected):
    if not isinstance(row, dict) or row.get("downloadId") != download or row.get("rejections") != []:
        return None, set()
    path = row.get("path")
    quality = row.get("quality")
    languages = row.get("languages")
    if not isinstance(path, str) or not path or not isinstance(quality, dict) or not positive((quality.get("quality") or {}).get("id")):
        return None, set()
    if not isinstance(languages, list) or not languages or not all(isinstance(x, dict) and positive(x.get("id")) for x in languages):
        return None, set()
    common = {"path": path, "folderName": row.get("folderName") or "",
              "quality": quality, "languages": languages,
              "releaseGroup": row.get("releaseGroup") or "",
              "indexerFlags": row.get("indexerFlags") or 0, "downloadId": download}
    entity = row.get("series" if service == "sonarr" else "movie") or {}
    if entity.get("id") != target:
        return None, set()
    if service == "sonarr":
        episodes = row.get("episodes")
        if not isinstance(episodes, list) or not episodes or any(
            not isinstance(e, dict) or not positive(e.get("id")) or e.get("hasFile") is not False for e in episodes
        ):
            return None, set()
        ids = {e["id"] for e in episodes}
        if len(ids) != len(episodes) or not ids <= expected:
            return None, set()
        return {**common, "seriesId": target, "episodeIds": sorted(ids),
                "releaseType": row.get("releaseType") or "unknown"}, ids
    if entity.get("hasFile") is not False:
        return None, set()
    return {**common, "movieId": target}, {target}


def plan_group(arr, group):
    service, rows, download = group["service"], group["_rows"], group["_download"]
    result = public(group)
    result.update(ready=False, files=[], reason="")
    if group["_command"]:
        result["reason"] = "Already submitted; refresh after the import completes."
        return result, []
    if any(not x.get("downloadId") or x.get("sizeleft") != 0 for x in rows):
        result["reason"] = "Missing a completed download identity."
        return result, []
    key = "seriesId" if service == "sonarr" else "movieId"
    targets = {x.get(key) for x in rows}
    if len(targets) != 1 or not positive(next(iter(targets))):
        result["reason"] = "No unique series or movie matches the grab."
        return result, []
    target = next(iter(targets))
    expected = {x.get("episodeId") for x in rows} if service == "sonarr" else {target}
    if not all(positive(i) for i in expected) or (service == "sonarr" and any(x.get("episodeHasFile") is not False for x in rows)):
        result["reason"] = "Episode numbers are unknown or an existing library file may be replaced."
        return result, []
    try:
        candidates = arr(service, "manualimport", params={"downloadId": download, "filterExistingFiles": "true"}, timeout=25)
        if not isinstance(candidates, list):
            raise ValueError("Unexpected candidates")
    except Exception:
        result["reason"] = "Arr could not examine this download."
        return result, []
    files, coverage = [], Counter()
    for row in candidates:
        f, ids = candidate_file(service, row, download, target, expected)
        display = {"name": str(row.get("name") or row.get("relativePath") or "File"),
                   "matched": bool(f), "rejections": [
                       str(x.get("reason") or x.get("message") or "Rejected") if isinstance(x, dict) else str(x)
                       for x in row.get("rejections", []) or []
                   ]}
        if service == "sonarr":
            display["episodes"] = ", ".join(
                ("S%02dE%02d" % (e["seasonNumber"], e["episodeNumber"]))
                for e in row.get("episodes", []) or [] if type(e.get("seasonNumber")) is int and type(e.get("episodeNumber")) is int
            )
        result["files"].append(display)
        if f:
            files.append(f)
            coverage.update(ids)
    if set(coverage) != expected or any(v != 1 for v in coverage.values()) or len({x["path"] for x in files}) != len(files):
        result["reason"] = "No complete, unique, conflict-free file match. Review in Arr."
        return result, []
    result["ready"] = True
    return result, files


def plan(arr, selection=None):
    groups, errors = read_groups(arr)
    if selection is not None:
        if not isinstance(selection, dict) or selection.get("service") not in SERVICES or not positive(selection.get("id")):
            raise ValueError("Invalid queue selection")
        groups = [g for g in groups if g["service"] == selection["service"] and g["id"] == selection["id"]]
        if not groups:
            raise ValueError("Queue entry is no longer awaiting import")
    results, planned = [], []
    for group in groups:
        public_row, files = plan_group(arr, group)
        results.append(public_row)
        if files:
            planned.append((group, public_row, files))
    keys = Counter()
    for g, _, files in planned:
        for file in files:
            for ident in file.get("episodeIds", [file.get("movieId")]):
                keys[(g["service"], ident)] += 1
    accepted = []
    for g, row, files in planned:
        if any(keys[(g["service"], ident)] != 1 for f in files for ident in f.get("episodeIds", [f.get("movieId")])):
            row["ready"] = False
            row["reason"] = "More than one download matches the same library item."
        else:
            accepted.append((g, files))
    digest = hashlib.sha256(json.dumps(
        [(g["service"], g["id"], files) for g, files in accepted], sort_keys=True
    ).encode()).hexdigest()
    return {"groups": results, "errors": errors, "digest": digest, "ready": len(accepted),
            "fileCount": sum(len(files) for _, files in accepted)}, accepted


def preview(arr, data):
    with LOCK:
        return plan(arr, data.get("selection"))[0]


def submit(arr, data):
    if data.get("confirmed") is not True:
        raise ValueError("Confirm the reviewed batch before importing")
    with LOCK:
        result, accepted = plan(arr, data.get("selection"))
        if not result["ready"] or data.get("digest") != result["digest"]:
            raise ValueError("The import plan changed. Review it again.")
        submitted, failed = [], []
        for service in SERVICES:
            batch = [(g, fs) for g, fs in accepted if g["service"] == service]
            if not batch:
                continue
            try:
                response = arr(service, "command", method="POST", body={
                    "name": "ManualImport", "importMode": "auto",
                    "files": [f for _, fs in batch for f in fs],
                }, timeout=25)
                if not positive(response.get("id")):
                    raise ValueError("No command acknowledgement")
                for g, _ in batch:
                    IN_FLIGHT[(service, g["_download"])] = response["id"]
                submitted.append({"service": service, "commandId": response["id"],
                                  "releases": len(batch), "files": sum(len(fs) for _, fs in batch)})
            except Exception:
                # The request may have reached Arr before the response failed.
                # Hold the affected releases until their queue entries disappear.
                for g, _ in batch:
                    IN_FLIGHT[(service, g["_download"])] = "uncertain"
                failed.append(service)
        return {"submitted": submitted, "failed": failed, "review": len(result["groups"])-result["ready"]}
