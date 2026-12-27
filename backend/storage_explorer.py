"""Read-only storage accounting from the Arr library indexes."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone


def byte_count(value):
    return value if type(value) is int and value >= 0 else None


def source_snapshot(service, arr):
    endpoint = "series" if service == "sonarr" else "movie"
    rows = arr(service, endpoint)
    if not isinstance(rows, list):
        raise ValueError("Invalid library response")
    titles, seasons = [], []
    for item in rows:
        stats = item.get("statistics") or {}
        size = byte_count(
            stats.get("sizeOnDisk") if service == "sonarr" else item.get("sizeOnDisk")
        )
        if service == "radarr" and size is None:
            size = byte_count(stats.get("sizeOnDisk"))
        title = str(item.get("title") or "Untitled")
        base = {
            "id": item["id"],
            "title": title,
            "year": item.get("year"),
            "service": service,
        }
        count = (
            stats.get("episodeFileCount")
            if service == "sonarr"
            else stats.get("movieFileCount")
        )
        titles.append({**base, "bytes": size, "files": byte_count(count)})
        if service == "sonarr":
            for season in item.get("seasons") or []:
                s = season.get("statistics") or {}
                number = season.get("seasonNumber")
                if type(number) is int:
                    seasons.append(
                        {
                            **base,
                            "season": number,
                            "bytes": byte_count(s.get("sizeOnDisk")),
                            "files": byte_count(s.get("episodeFileCount")),
                        }
                    )
    return {"online": True, "titles": titles, "seasons": seasons}


def storage_snapshot(arr):
    sources = {}
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = {
            service: pool.submit(source_snapshot, service, arr)
            for service in ("sonarr", "radarr")
        }
        for service, future in futures.items():
            try:
                sources[service] = future.result()
            except Exception:
                sources[service] = {"online": False, "titles": [], "seasons": []}
    result = {"checked": datetime.now(timezone.utc).isoformat(), "sources": {}}
    for service, source in sources.items():
        rows = source["titles"]
        known = [r["bytes"] for r in rows if r["bytes"] is not None]
        unknown = len(rows) - len(known)
        result["sources"][service] = {
            "online": source["online"],
            "bytes": sum(known) if source["online"] and (known or not rows) else None,
            "unknown": unknown if source["online"] else None,
            "storedTitles": sum(n > 0 for n in known) if source["online"] else None,
        }

    def ranked(rows):
        return sorted(
            [r for r in rows if r["bytes"] is None or r["bytes"] > 0],
            key=lambda r: (
                r["bytes"] is None,
                -(r["bytes"] or 0),
                r["title"].casefold(),
                r.get("season", -1),
            ),
        )

    result["shows"] = ranked(sources["sonarr"]["titles"])
    result["movies"] = ranked(sources["radarr"]["titles"])
    result["seasons"] = ranked(sources["sonarr"]["seasons"])
    return result
