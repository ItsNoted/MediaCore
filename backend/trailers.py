"""On-demand trailer metadata. No video transfers or hosting."""

import re

import requests

import discover


_YOUTUBE_KEY = re.compile(r"[A-Za-z0-9_-]{11}")
_IMDB_ID = re.compile(r"tt[0-9]{7,12}")
_LANGUAGE = re.compile(r"[a-z]{2}")


def _valid_id(value):
    return type(value) is int and 0 < value < 100000000


def _find_tv(key, external_id, source):
    response = discover.tmdb_call(
        key,
        "/find/" + str(external_id),
        {"external_source": source, "language": "en-US"},
    )
    matches = {
        row["id"]: row
        for row in response.get("tv_results", [])
        if isinstance(row, dict) and _valid_id(row.get("id"))
    }
    # Never guess among ambiguous ID mappings.
    return next(iter(matches.values())) if len(matches) == 1 else None


def _resolve(key, kind, source, ident):
    if source == "tmdb":
        return {"id": ident}
    if kind != "tv":
        raise ValueError("Invalid trailer source")
    if source == "tvdb":
        return _find_tv(key, ident, "tvdb_id")
    # TVmaze discovery titles may not have a TVDB ID. Use exact external IDs,
    # never a fuzzy title search (different remakes can share a title).
    try:
        response = requests.get(
            "https://api.tvmaze.com/shows/" + str(ident),
            timeout=10,
            allow_redirects=False,
        )
        if response.status_code == 404:
            return None
        if not response.ok:
            raise ValueError("TVmaze metadata temporarily unavailable")
        externals = response.json().get("externals") or {}
    except requests.RequestException:
        raise ValueError("TVmaze metadata temporarily unavailable") from None
    tvdb_id = externals.get("thetvdb")
    if _valid_id(tvdb_id):
        match = _find_tv(key, tvdb_id, "tvdb_id")
        if match:
            return match
    imdb_id = externals.get("imdb")
    if isinstance(imdb_id, str) and _IMDB_ID.fullmatch(imdb_id):
        return _find_tv(key, imdb_id, "imdb_id")
    return None


def _best_video(rows):
    """Return a safe, provider-specific descriptor, not an upstream URL."""
    candidates = [
        row
        for row in rows
        if isinstance(row, dict)
        and row.get("site") == "YouTube"
        and row.get("type") in ("Trailer", "Teaser")
        and isinstance(row.get("key"), str)
        and _YOUTUBE_KEY.fullmatch(row["key"])
    ]
    if not candidates:
        return None

    def rank(row):
        language = row.get("iso_639_1")
        return (
            row["type"] == "Trailer",
            language == "en" and row.get("official") is True,
            language == "en",
            row.get("official") is True,
            str(row.get("published_at") or ""),
        )

    row = max(candidates, key=rank)
    return {
        "key": row["key"],
        "name": str(row.get("name") or row["type"])[:160],
        "type": row["type"],
        "language": str(row.get("iso_639_1") or "")[:12],
        "official": row.get("official") is True,
    }


def lookup(state, kind, source, ident):
    if (
        kind not in ("tv", "movie")
        or source not in ("tmdb", "tvdb", "tvmaze")
        or not _valid_id(ident)
        or (kind == "movie" and source != "tmdb")
    ):
        raise ValueError("Invalid trailer source")
    path = discover.keypath(state)
    if not path.is_file():
        return {"configured": False, "trailer": None}
    key = path.read_text().strip()
    try:
        media = _resolve(key, kind, source, ident)
        if not media:
            return {"configured": True, "trailer": None}
        title_path = f"/{kind}/{media['id']}"
        rows = discover.tmdb_call(
            key, title_path + "/videos", {"language": "en-US"}
        ).get("results", [])
        best = _best_video(rows)
        # An English trailer always takes priority. If none is listed, try
        # the original language; for a teaser-only result this can find a trailer.
        if not best or best["type"] == "Teaser":
            try:
                original = media.get("original_language")
                if original is None:
                    original = discover.tmdb_call(key, title_path).get(
                        "original_language"
                    )
                if (
                    isinstance(original, str)
                    and original != "en"
                    and _LANGUAGE.fullmatch(original)
                ):
                    more = discover.tmdb_call(
                        key, title_path + "/videos", {"language": original}
                    ).get("results", [])
                    best = _best_video([*rows, *more])
            except (ValueError, requests.RequestException, TypeError):
                if best is None:
                    raise
        return {"configured": True, "trailer": best}
    except (ValueError, requests.RequestException, KeyError, TypeError):
        # Upstream failures must not disclose a URL or its API key.
        raise ValueError(
            "Trailer metadata is temporarily unavailable. Try again."
        ) from None
