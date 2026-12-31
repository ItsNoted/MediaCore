"""US subscription streaming providers, verified against TMDB watch/providers/movie and tv.
Provider IDs cover direct subscriptions/tier variants, not separately billed add-on channels.
"""

import datetime as dt

PROVIDERS = {
    "netflix": ("Netflix", (8, 1796, 175)),
    "hulu": ("Hulu", (15,)),
    "apple-tv": ("Apple TV", (350,)),
    "prime-video": ("Prime Video", (9, 2100)),
    "hbo-max": ("HBO Max", (1899,)),
    "disney-plus": ("Disney+", (337,)),
    "paramount-plus": ("Paramount+", (2303, 2616)),
    "peacock": ("Peacock", (386, 387)),
    "amc-plus": ("AMC+", (526,)),
    "starz": ("STARZ", (43,)),
}


def tmdb_row(x, kind):
    tv = kind == "tv"
    title = x.get("name" if tv else "title")
    if not title or x.get("adult") or x.get("original_language") != "en":
        return None
    date = x.get("first_air_date" if tv else "release_date") or ""
    return {
        "id": x["id"],
        "tmdbId": x["id"],
        "sourceKind": "tmdb-tv" if tv else "movie",
        "title": title,
        "year": date[:4],
        "date": date,
        "original_language": "en",
        "rating": x.get("vote_average") if x.get("vote_count") else None,
        "poster": (
            ("https://image.tmdb.org/t/p/w342" + x["poster_path"])
            if x.get("poster_path")
            else None
        ),
        "url": "https://www.themoviedb.org/" + kind + "/" + str(x["id"]),
    }


def discover_provider(key, call, kind, provider, mode, genre, page, sort="default"):
    if provider not in PROVIDERS or kind not in ("movie", "tv"):
        raise ValueError("Unknown streaming provider")
    if genre and not genre.isdecimal():
        raise ValueError("Invalid provider genre")
    label, ids = PROVIDERS[provider]
    params = {
        "page": min(page, 500),
        "watch_region": "US",
        "with_watch_providers": "|".join(map(str, ids)),
        "with_watch_monetization_types": "flatrate|ads",
        "with_original_language": "en",
        "include_adult": "false",
        "sort_by": "popularity.desc",
        "language": "en-US",
    }
    if genre:
        params["with_genres"] = genre
    if mode == "upcoming":
        today = dt.date.today()
        field = "first_air_date" if kind == "tv" else "primary_release_date"
        params.update(
            {
                field + ".gte": today.isoformat(),
                field + ".lte": (today + dt.timedelta(days=120)).isoformat(),
                "sort_by": field + ".asc",
            }
        )
    if sort == "recent_popular" and kind == "tv" and mode == "popular":
        today = dt.date.today()
        params.update({
            "first_air_date.gte": (today - dt.timedelta(days=730)).isoformat(),
            "first_air_date.lte": today.isoformat(),
            "sort_by": "popularity.desc",
        })
    if sort in ("newest", "oldest"):
        field = "first_air_date" if kind == "tv" else "primary_release_date"
        params["sort_by"] = field + (".desc" if sort == "newest" else ".asc")
        if mode != "upcoming":
            params[field + ".lte"] = dt.date.today().isoformat()
    data = call(key, "/discover/" + kind, params)
    rows = [
        row for x in data.get("results", [])
        if (row := tmdb_row(x, kind))
        and (sort != "recent_popular" or row["poster"])
    ]
    return {
        "configured": True,
        "provider": provider,
        "providerLabel": label,
        "rows": rows,
        "pageSize": 20,
        "total": 20 * min(500, int(data.get("total_pages", 1))),
    }
