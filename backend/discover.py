import html
from streaming_providers import discover_provider, tmdb_row
from concurrent.futures import ThreadPoolExecutor
import datetime as dt, json, pathlib, sqlite3, threading, time, re, os, requests, tempfile

_LOCK = threading.Lock()
_WORK = {}
_MOVIES = {}
_TV_GENRES = {}
_BASE = "https://api.tvmaze.com"
_TMDB = "https://api.themoviedb.org/3"
_ENGLISH_SQL = "json_extract(data, '$.language') = 'English'"
_STATUS_POOL = ThreadPoolExecutor(max_workers=3, thread_name_prefix="tv-status")
_STATUS_PENDING = set()
_STATUS_TTL = 86400 * 7
_STATUS_RETRY = 900


def db(state):
    p = pathlib.Path(state) / "discover.sqlite3"
    c = sqlite3.connect(p, timeout=10)
    c.execute("pragma journal_mode=WAL")
    c.execute(
        "create table if not exists shows(id integer primary key, title text, network text, premiered text, weight integer, data text)"
    )
    c.execute("create table if not exists meta(k text primary key,v text)")
    # Existing index rows did not retain language. Reset paging once, preserve rows and hide unknown language.
    if not c.execute("select 1 from meta where k='language-index-v1'").fetchone():
        c.execute("insert or ignore into meta values('language-index-v1','1')")
        if c.execute("select changes()").fetchone()[0]:
            c.executemany(
                "insert or replace into meta values(?,?)",
                [("page", "0"), ("done", "0"), ("seed", ""), ("error", "")],
            )
            c.execute(
                "create index if not exists discover_english_weight on shows(weight desc,title) where "
                + _ENGLISH_SQL
            )
            c.execute(
                "create index if not exists discover_english_network on shows(network) where "
                + _ENGLISH_SQL
            )
    # Chronological sort previously had to scan every English row and build
    # a temporary sort tree. Match the exact date order and tie breakers.
    if not c.execute("select 1 from meta where k='date-sort-index-v1'").fetchone():
        for index_name, direction in (("newest", "desc"), ("oldest", "asc")):
            c.execute(
                f"create index if not exists discover_english_{index_name} on shows("
                f"(premiered is null or premiered='') asc, premiered {direction}, weight desc, title asc) where "
                + _ENGLISH_SQL
            )
        c.execute("insert or ignore into meta values('date-sort-index-v1','1')")
    # The legacy index discarded vote averages. Refresh it once using the
    # existing paced bulk indexer, retaining every existing catalog row.
    if not c.execute("select 1 from meta where k='rating-index-v1'").fetchone():
        c.execute("insert or ignore into meta values('rating-index-v1','1')")
        if c.execute("select changes()").fetchone()[0] and getmeta(c, "done", "0") != "0":
            c.executemany(
                "insert or replace into meta values(?,?)",
                [("page", "0"), ("done", "0")],
            )
    c.commit()
    return c


def getmeta(c, k, default):
    r = c.execute("select v from meta where k=?", (k,)).fetchone()
    return r[0] if r else default


def putmeta(c, k, v):
    c.execute("insert or replace into meta values(?,?)", (k, str(v)))


def normalize(x):
    n = x.get("network") or x.get("webChannel") or {}
    external = x.get("externals") or {}
    return dict(
        id=x["id"],
        title=x["name"],
        year=(x.get("premiered") or "")[:4],
        date=x.get("premiered") or "",
        network=n.get("name") or "Unknown",
        genres=x.get("genres") or [],
        weight=x.get("weight") or 0,
        poster=(x.get("image") or {}).get("medium"),
        tvdbId=external.get("thetvdb"),
        url=x.get("url"),
        status=x.get("status"),
        language=x.get("language"),
        rating=(x.get("rating") or {}).get("average"),
    )


def insert(c, rows):
    for x in rows:
        a = normalize(x)
        c.execute(
            "insert or replace into shows values(?,?,?,?,?,?)",
            (a["id"], a["title"], a["network"], a["date"], a["weight"], json.dumps(a)),
        )


def index(state):
    try:
        with db(state) as c:
            page = int(getmeta(c, "page", 0))
            done = float(getmeta(c, "done", 0))
            if done and time.time() - done < 86400 * 7:
                return
            if done:
                page = 0
                putmeta(c, "done", 0)
                putmeta(c, "page", 0)
            if not getmeta(c, "seed", ""):
                try:
                    # Seed with the next 7 days of US broadcast/cable TV schedules while full index fills.
                    for d in range(7):
                        for endpoint, extra in (
                            ("/schedule", {"country": "US"}),
                            ("/schedule/web", {}),
                        ):
                            r = requests.get(
                                _BASE + endpoint,
                                params={
                                    **extra,
                                    "date": (
                                        dt.date.today() + dt.timedelta(days=d)
                                    ).isoformat(),
                                },
                                timeout=20,
                            )
                            if r.ok:
                                insert(
                                    c,
                                    [
                                        x.get("show")
                                        or x.get("_embedded", {}).get("show")
                                        for x in r.json()
                                        if x.get("show")
                                        or x.get("_embedded", {}).get("show")
                                    ],
                                )
                                c.commit()
                            time.sleep(0.6)
                    putmeta(c, "seed", 1)
                    c.commit()
                except Exception:
                    pass
        while True:
            r = requests.get(_BASE + "/shows", params={"page": page}, timeout=25)
            if r.status_code == 404:
                with db(state) as c:
                    putmeta(c, "done", time.time())
                    putmeta(c, "error", "")
                break
            if r.status_code == 429:
                time.sleep(15)
                continue
            r.raise_for_status()
            rows = r.json()
            with db(state) as c:
                insert(c, rows)
                page += 1
                putmeta(c, "page", page)
                putmeta(c, "error", "")
            time.sleep(0.6)
    except Exception:
        with db(state) as c:
            putmeta(
                c,
                "error",
                "TVmaze index temporarily unavailable. Retrying on next visit.",
            )
    finally:
        with _LOCK:
            _WORK.pop(str(state), None)


def start(state):
    with _LOCK:
        if str(state) in _WORK:
            return
        # Avoid launching threads on every page once completed.
        with db(state) as c:
            if time.time() - float(getmeta(c, "done", 0)) < 86400 * 7:
                return
        _WORK[str(state)] = True
        threading.Thread(target=index, args=(state,), daemon=True).start()


def keypath(state):
    return pathlib.Path(state) / "discover-tmdb.key"


def settings(state):
    return {"configured": keypath(state).is_file()}


def tmdb_call(key, path, params=None):
    try:
        r = requests.get(
            _TMDB + path,
            params={"api_key": key, **(params or {})},
            timeout=15,
            allow_redirects=False,
        )
        if not r.ok:
            raise ValueError("TMDB returned HTTP " + str(r.status_code))
        return r.json()
    except requests.RequestException:
        raise ValueError("Unable to contact TMDB") from None


def save(state, d):
    if d.get("clear") is True:
        keypath(state).unlink(missing_ok=True)
    else:
        key = d.get("apiKey", "")
        if not isinstance(key, str) or not re.fullmatch(
            r"[a-fA-F0-9]{32}", key.strip()
        ):
            raise ValueError("Enter your 32-character TMDB v3 API key")
        key = key.strip()
        tmdb_call(key, "/configuration")
        fd, path = tempfile.mkstemp(dir=state, prefix=".tmdb-")
        try:
            with os.fdopen(fd, "w") as f:
                f.write(key)
            os.replace(path, keypath(state))
        finally:
            if os.path.exists(path):
                os.unlink(path)
    with _LOCK:
        _MOVIES.clear()
    return settings(state)


def _status_table(c):
    c.execute(
        "create table if not exists tmdb_tv_status(id integer primary key, status text, expires real)"
    )
    c.execute(
        "create table if not exists title_preview(kind text,id integer,checked real,data text,primary key(kind,id))"
    )


def _fetch_tv_status(state, ident, pending):
    # Exact TMDB ID; never infer a status from dates or titles.
    status, ttl = None, _STATUS_RETRY
    try:
        if keypath(state).is_file():
            x = tmdb_call(
                keypath(state).read_text().strip(),
                "/tv/" + str(ident),
                {"language": "en-US"},
            )
            if x.get("id") == ident and x.get("original_language") == "en":
                status = x.get("status")
                status = status if isinstance(status, str) and status else None
                ttl = _STATUS_TTL
        with db(state) as c:
            _status_table(c)
            c.execute(
                "insert or replace into tmdb_tv_status values(?,?,?)",
                (ident, status, time.time() + ttl),
            )
    except (ValueError, requests.RequestException, OSError, sqlite3.Error):
        # Back off failed requests without marking the title ended or ongoing.
        try:
            with db(state) as c:
                _status_table(c)
                c.execute(
                    "insert or replace into tmdb_tv_status values(?,?,?)",
                    (ident, None, time.time() + _STATUS_RETRY),
                )
        except sqlite3.Error:
            pass
    finally:
        with _LOCK:
            _STATUS_PENDING.discard(pending)


def enrich_tv_status(state, result):
    """Return cached status immediately; resolve missing provider metadata off the request path."""
    ids = {
        row["id"]
        for row in result.get("rows", [])
        if row.get("sourceKind") == "tmdb-tv"
        and type(row.get("id")) is int
        and 0 < row["id"] < 100000000
    }
    if not ids:
        return result
    now = time.time()
    placeholders = ",".join("?" for _ in ids)
    with db(state) as c:
        _status_table(c)
        statuses = {
            ident: status
            for ident, status in c.execute(
                "select id,status from tmdb_tv_status where expires>? and id in ("
                + placeholders
                + ")",
                [now, *ids],
            )
        }
        # Reuse fresh details already fetched for previews, including their precise IDs.
        for ident, raw in c.execute(
            "select id,data from title_preview where kind='tmdb-tv' and checked>? and id in ("
            + placeholders
            + ")",
            [now - _STATUS_TTL, *ids],
        ):
            detail = json.loads(raw)
            if detail.get("original_language") == "en" and detail.get("status"):
                statuses[ident] = detail["status"]
    if keypath(state).is_file():
        for ident in sorted(ids - statuses.keys()):
            pending = (str(state), ident)
            with _LOCK:
                if pending in _STATUS_PENDING:
                    continue
                # Bound pending work; subsequent cached page refreshes pick up any remaining IDs.
                if len(_STATUS_PENDING) >= 108:
                    break
                _STATUS_PENDING.add(pending)
            _STATUS_POOL.submit(_fetch_tv_status, state, ident, pending)
    return {
        **result,
        "rows": [
            (
                {**row, "status": statuses[row["id"]]}
                if row.get("sourceKind") == "tmdb-tv" and statuses.get(row["id"])
                else row
            )
            for row in result.get("rows", [])
        ],
    }


def cached_tv_ratings(c, rows):
    """Reuse exact cached TVmaze ratings while the bulk index refreshes."""
    missing = {r["id"] for r in rows if "rating" not in r and type(r.get("id")) is int}
    if not missing:
        return rows
    marks = ",".join("?" for _ in missing)
    _status_table(c)
    ratings = {}
    for ident, raw in c.execute(
        "select id,data from shows where id in (" + marks + ")", list(missing)
    ):
        info = json.loads(raw)
        if "rating" in info:
            ratings[ident] = info["rating"]
    for ident, raw in c.execute(
        "select id,data from title_preview where kind='tv' and id in (" + marks + ")",
        list(missing),
    ):
        info = json.loads(raw)
        if ident not in ratings and "rating" in info:
            ratings[ident] = info["rating"]
    return [
        {**r, "rating": ratings[r["id"]]} if r["id"] in ratings and "rating" not in r else r
        for r in rows
    ]

def _sort_dated_rows(rows, sort):
    known = [x for x in rows if x.get("date")]
    unknown = [x for x in rows if not x.get("date")]
    return sorted(known, key=lambda x: x["date"], reverse=sort == "newest") + unknown


def discover(state, q):
    kind = q.get("kind", ["tv"])[0]
    mode = q.get("mode", ["popular"])[0]
    network = q.get("network", [""])[0][:160]
    term = q.get("q", [""])[0][:100]
    genre = q.get("genre", [""])[0][:100]
    provider = q.get("provider", [""])[0][:40]
    sort = q.get("sort", ["default"])[0]
    if sort not in ("default", "newest", "oldest", "recent_popular"):
        raise ValueError("Invalid discovery sort")
    if sort == "recent_popular" and (kind != "tv" or mode != "popular" or term):
        sort = "default"
    try:
        page = max(1, min(10000, int(q.get("page", ["1"])[0])))
    except ValueError:
        raise ValueError("Invalid page")
    if provider:
        if term or network:
            raise ValueError("Choose provider browsing or title/network search")
        if not keypath(state).is_file():
            return {"rows": [], "configured": False, "total": 0}
        key = keypath(state).read_text().strip()
        cache = (str(state), "provider", provider, kind, mode, genre, page, sort)
        with _LOCK:
            cached = _MOVIES.get(cache)
        if cached and time.time() - cached[0] < 3600:
            return enrich_tv_status(state, cached[1])
        result = discover_provider(
            key, tmdb_call, kind, provider, mode, genre, page, sort
        )
        genre_cache = (str(state), "provider-genres", kind)
        with _LOCK:
            g = _MOVIES.get(genre_cache)
        if not g or time.time() - g[0] > 86400:
            genres = [
                {"value": str(x["id"]), "label": x["name"]}
                for x in tmdb_call(
                    key, "/genre/" + kind + "/list", {"language": "en-US"}
                ).get("genres", [])
            ]
            with _LOCK:
                _MOVIES[genre_cache] = (time.time(), genres)
        else:
            genres = g[1]
        result["genres"] = genres
        with _LOCK:
            _MOVIES[cache] = (time.time(), result)
        return enrich_tv_status(state, result)
    if kind == "movie":
        page = min(page, 500)
        if not keypath(state).is_file():
            return {"rows": [], "configured": False, "total": 0}
        key = keypath(state).read_text().strip()
        # Genre browse uses TMDB Discover, not the weekly trending feed.
        if genre and not genre.isdecimal():
            raise ValueError("Invalid movie genre")
        if genre and term:
            raise ValueError("Choose a movie genre or title search")
        genre_cache = (str(state), "genre-list")
        with _LOCK:
            g = _MOVIES.get(genre_cache)
        if not g or time.time() - g[0] > 86400:
            movie_genres = [
                {"value": str(x["id"]), "label": x["name"]}
                for x in tmdb_call(key, "/genre/movie/list", {"language": "en-US"}).get(
                    "genres", []
                )
            ]
            with _LOCK:
                _MOVIES[genre_cache] = (time.time(), movie_genres)
        else:
            movie_genres = g[1]
        if genre and genre not in {x["value"] for x in movie_genres}:
            raise ValueError("Unknown movie genre")
        cache = (str(state), mode, page, term, genre, sort)
        with _LOCK:
            r = _MOVIES.get(cache)
        if r and time.time() - r[0] < 3600:
            return r[1]
        path = (
            "/search/movie"
            if term
            else "/movie/upcoming" if mode == "upcoming" else "/trending/movie/week"
        )
        params = {"page": page, "query": term} if term else {"page": page}
        if genre or (sort != "default" and not term):
            path = "/discover/movie"
            params = {
                "page": page,
                "include_adult": "false",
                "sort_by": "popularity.desc",
                "with_original_language": "en",
            }
            if genre:
                params["with_genres"] = genre
            if mode == "upcoming":
                today = dt.date.today()
                params.update(
                    {
                        "primary_release_date.gte": today.isoformat(),
                        "primary_release_date.lte": (
                            today + dt.timedelta(days=120)
                        ).isoformat(),
                        "sort_by": "primary_release_date.asc",
                    }
                )
        if sort != "default" and not term:
            params["sort_by"] = "primary_release_date." + (
                "desc" if sort == "newest" else "asc"
            )
            if mode != "upcoming":
                params["primary_release_date.lte"] = dt.date.today().isoformat()
        data = tmdb_call(key, path, params)
        result = {
            "configured": True,
            "genres": movie_genres,
            "rows": [
                dict(
                    id=x["id"],
                    tmdbId=x["id"],
                    title=x["title"],
                    original_language=x.get("original_language"),
                    year=(x.get("release_date") or "")[:4],
                    date=x.get("release_date"),
                    poster=(
                        "https://image.tmdb.org/t/p/w342" + x["poster_path"]
                        if x.get("poster_path")
                        else None
                    ),
                    url="https://www.themoviedb.org/movie/" + str(x["id"]),
                )
                for x in data.get("results", [])
                if not x.get("adult") and x.get("original_language") == "en"
            ],
            "total": min(500, int(data.get("total_pages", 1))) * 20,
        }
        if term and sort != "default":
            # TMDB search has no server-side chronological sorting. Retain search relevance
            # and pagination, and sort only the results on the returned page explicitly.
            result["rows"] = _sort_dated_rows(result["rows"], sort)
            result["sortScope"] = "page"
        with _LOCK:
            _MOVIES[cache] = (time.time(), result)
        return result
    if kind != "tv":
        raise ValueError("Invalid kind")
    start(state)
    with db(state) as c:
        where = [_ENGLISH_SQL]
        args = []
        if network:
            where += ["network=?"]
            args += [network]
        if genre:
            where += [
                "EXISTS (SELECT 1 FROM json_each(shows.data, '$.genres') AS g WHERE g.value = ?)"
            ]
            args += [genre]
        if term:
            where += ["instr(lower(title),lower(?))>0"]
            args += [term]
        if mode == "upcoming":
            where += ["premiered>=?"]
            args += [dt.date.today().isoformat()]
        if sort == "recent_popular":
            today = dt.date.today()
            where += ["premiered between ? and ?", "nullif(json_extract(data, '$.poster'),'') is not null"]
            args += [(today - dt.timedelta(days=730)).isoformat(), today.isoformat()]
        clause = " where " + " and ".join(where) if where else ""
        order = (
            "premiered asc, weight desc"
            if mode == "upcoming"
            else "weight desc, title asc"
        )
        if sort == "recent_popular":
            order = "weight desc, premiered desc, title asc, id asc"
        elif sort != "default":
            order = (
                "(premiered is null or premiered='') asc, premiered "
                + ("desc" if sort == "newest" else "asc")
                + ", weight desc, title asc"
            )
        total = c.execute("select count(*) from shows" + clause, args).fetchone()[0]
        rows = c.execute(
            "select data from shows"
            + clause
            + " order by "
            + order
            + " limit 36 offset ?",
            args + [(page - 1) * 36],
        ).fetchall()
        networks = [
            r[0]
            for r in c.execute(
                "select distinct network from shows where network!='Unknown' and "
                + _ENGLISH_SQL
                + " order by network collate nocase"
            )
        ]
        with _LOCK:
            cached = _TV_GENRES.get(str(state))
        if not cached or time.time() - cached[0] > 180:
            genres = [
                {
                    "value": r[0],
                    "label": ("Science Fiction" if r[0] == "Science-Fiction" else r[0]),
                }
                for r in c.execute(
                    "select distinct g.value from shows,json_each(shows.data, '$.genres') g where g.type='text' and "
                    + _ENGLISH_SQL
                    + " order by g.value collate nocase"
                )
            ]
            with _LOCK:
                _TV_GENRES[str(state)] = (time.time(), genres)
        else:
            genres = cached[1]
        return {
            "rows": cached_tv_ratings(c, [json.loads(x[0]) for x in rows]),
            "networks": networks,
            "genres": genres,
            "total": total,
            "indexed": c.execute(
                "select count(*) from shows where " + _ENGLISH_SQL
            ).fetchone()[0],
            "indexing": not bool(float(getmeta(c, "done", 0))),
            "error": getmeta(c, "error", ""),
        }


def preview(state, kind, ident, *, allow_library_language=False):
    if (
        kind not in ("tv", "movie", "tmdb-tv")
        or type(ident) is not int
        or not 0 < ident < 100000000
    ):
        raise ValueError("Invalid title")
    if kind != "tv" and not keypath(state).is_file():
        raise ValueError("Connect TMDB to see movie details")
    with db(state) as c:
        c.execute(
            "create table if not exists title_preview(kind text,id integer,checked real,data text,primary key(kind,id))"
        )
        cached = c.execute(
            "select checked,data from title_preview where kind=? and id=?",
            (kind, ident),
        ).fetchone()
    cached_data = json.loads(cached[1]) if cached else {}
    is_english = lambda x: allow_library_language or (
        x.get("language") == "English"
        if kind == "tv"
        else x.get("original_language") == "en"
    )
    if (
        cached
        and time.time() - cached[0] < 86400 * (1 if kind != "movie" and cached_data.get("status") not in ("Ended", "Canceled", "Cancelled") else 7)
        and "cast" in cached_data
        and (kind == "movie" or "seasonCount" in cached_data)
        and is_english(cached_data)
    ):
        return cached_data

    def clean(value):
        return re.sub(
            r"\s+", " ", html.unescape(re.sub(r"<[^>]*>", " ", str(value or "")))
        ).strip()

    try:
        if kind == "tv":
            r = requests.get(
                _BASE + "/shows/" + str(ident),
                params={"embed[]": ["cast", "seasons"]},
                timeout=12,
                allow_redirects=False,
            )
            if not r.ok:
                raise ValueError("TVmaze details unavailable")
            x = r.json()
            result = {
                **normalize(x),
                "summary": clean(x.get("summary")),
                "rating": (x.get("rating") or {}).get("average"),
                "runtime": x.get("averageRuntime") or x.get("runtime"),
                "ended": x.get("ended"),
                "language": x.get("language"),
                "type": x.get("type"),
            }
            embedded = x.get("_embedded") or {}
            seasons = embedded.get("seasons")
            result["seasonCount"] = (
                len({s["number"] for s in seasons if isinstance(s, dict)
                     and type(s.get("number")) is int and s["number"] > 0})
                if isinstance(seasons, list) else None
            )
            cast = embedded.get("cast", [])
            result["cast"] = [
                dict(
                    id=(a.get("person") or {}).get("id"),
                    name=(a.get("person") or {}).get("name"),
                    character=(a.get("character") or {}).get("name"),
                    photo=((a.get("person") or {}).get("image") or {}).get("medium"),
                )
                for a in cast
                if (a.get("person") or {}).get("name")
            ]
        else:
            x = tmdb_call(
                keypath(state).read_text().strip(),
                ("/tv/" if kind == "tmdb-tv" else "/movie/") + str(ident),
                {"language": "en-US", "append_to_response": "credits,external_ids"},
            )
            result = dict(
                id=ident,
                title=x.get("name" if kind == "tmdb-tv" else "title"),
                tvdbId=(
                    (x.get("external_ids") or {}).get("tvdb_id")
                    if kind == "tmdb-tv"
                    else None
                ),
                original_language=x.get("original_language"),
                year=(
                    x.get("first_air_date" if kind == "tmdb-tv" else "release_date")
                    or ""
                )[:4],
                date=x.get("first_air_date" if kind == "tmdb-tv" else "release_date"),
                genres=[g["name"] for g in x.get("genres", [])],
                summary=clean(x.get("overview")),
                rating=x.get("vote_average") if x.get("vote_count") else None,
                runtime=(
                    (x.get("episode_run_time") or [None])[0]
                    if kind == "tmdb-tv"
                    else x.get("runtime")
                ),
                status=x.get("status"),
                poster=(
                    "https://image.tmdb.org/t/p/w342" + x["poster_path"]
                    if x.get("poster_path")
                    else None
                ),
                url="https://www.themoviedb.org/"
                + ("tv" if kind == "tmdb-tv" else "movie")
                + "/"
                + str(ident),
            )
            if kind == "tmdb-tv":
                count = x.get("number_of_seasons")
                result["seasonCount"] = count if type(count) is int and count >= 0 else None
            result["cast"] = [
                dict(
                    id=a.get("id"),
                    name=a.get("name"),
                    character=a.get("character"),
                    photo=(
                        "https://image.tmdb.org/t/p/w185" + a["profile_path"]
                        if a.get("profile_path")
                        else None
                    ),
                )
                for a in sorted(
                    (x.get("credits") or {}).get("cast", []),
                    key=lambda a: a.get("order", 0),
                )
                if a.get("name")
            ]
    except (ValueError, requests.RequestException):
        if cached and is_english(cached_data):
            return cached_data
        raise ValueError("Details temporarily unavailable. Try again.") from None
    if not is_english(result):
        raise ValueError("Title is not confirmed as English")
    with db(state) as c:
        c.execute(
            "insert or replace into title_preview values(?,?,?,?)",
            (kind, ident, time.time(), json.dumps(result)),
        )
    return result


def library_cast(state, kind, external_id):
    """Return cast for a library title, even when its language is not English."""
    if (
        kind not in ("tv", "movie")
        or type(external_id) is not int
        or not 0 < external_id < 100000000
    ):
        raise ValueError("Invalid library title")
    if kind == "movie" and not keypath(state).is_file():
        return {"cast": []}
    try:
        ident = external_id
        if kind == "tv":
            # TVDB is Sonarr's authoritative ID. Reuse the indexed TVmaze mapping where possible.
            with db(state) as c:
                row = c.execute(
                    "select id from shows where json_extract(data, '$.tvdbId') = ? limit 1",
                    (external_id,),
                ).fetchone()
            if row:
                ident = row[0]
            else:
                response = requests.get(
                    _BASE + "/lookup/shows",
                    params={"thetvdb": external_id},
                    timeout=10,
                    allow_redirects=False,
                )
                if response.status_code in (301, 302, 303, 307, 308):
                    from urllib.parse import urlsplit

                    location = urlsplit(response.headers.get("Location", ""))
                    match = re.fullmatch(r"/shows/([1-9][0-9]*)", location.path)
                    if not match or location.netloc not in ("", "api.tvmaze.com"):
                        return {"cast": []}
                    ident = int(match[1])
                elif response.ok:
                    ident = response.json().get("id")
                else:
                    return {"cast": []}
                if type(ident) is not int or not 0 < ident < 100000000:
                    return {"cast": []}
        return {
            "cast": preview(state, kind, ident, allow_library_language=True).get(
                "cast", []
            )
        }
    except (ValueError, requests.RequestException):
        return {"cast": []}


def actor_credits(state, kind, ident, page=1, sort="default"):
    """Provider person IDs are authoritative. Fetch filmography once, filter English and cache."""
    if (
        kind not in ("tv", "movie", "tmdb-tv")
        or type(ident) is not int
        or not 0 < ident < 100000000
        or type(page) is not int
        or page < 1
    ):
        raise ValueError("Invalid actor or page")
    if kind != "tv" and not keypath(state).is_file():
        raise ValueError("Connect TMDB to see filmographies")
    with db(state) as c:
        c.execute(
            "create table if not exists actor_credits(kind text,id integer,checked real,data text,primary key(kind,id))"
        )
        cached = c.execute(
            "select checked,data from actor_credits where kind=? and id=?",
            (kind, ident),
        ).fetchone()
    rows = json.loads(cached[1]) if cached else None
    if rows is None or time.time() - cached[0] > 86400 * 7:
        try:
            if kind == "tmdb-tv":
                response = tmdb_call(
                    keypath(state).read_text().strip(),
                    "/person/" + str(ident) + "/tv_credits",
                    {"language": "en-US"},
                )
                found = [
                    row for x in response.get("cast", []) if (row := tmdb_row(x, "tv"))
                ]
            elif kind == "movie":
                response = tmdb_call(
                    keypath(state).read_text().strip(),
                    "/person/" + str(ident) + "/movie_credits",
                    {"language": "en-US"},
                )
                found = [
                    dict(
                        id=x["id"],
                        tmdbId=x["id"],
                        title=x["title"],
                        original_language=x.get("original_language"),
                        year=(x.get("release_date") or "")[:4],
                        date=x.get("release_date"),
                        poster=(
                            "https://image.tmdb.org/t/p/w342" + x["poster_path"]
                            if x.get("poster_path")
                            else None
                        ),
                        url="https://www.themoviedb.org/movie/" + str(x["id"]),
                    )
                    for x in response.get("cast", [])
                    if x.get("title")
                    and not x.get("adult")
                    and x.get("original_language") == "en"
                ]
            else:
                response = requests.get(
                    _BASE + "/people/" + str(ident) + "/castcredits",
                    params={"embed": "show"},
                    timeout=15,
                    allow_redirects=False,
                )
                if not response.ok:
                    raise ValueError("TVmaze cast credits unavailable")
                shows = [
                    (x.get("_embedded") or {}).get("show") for x in response.json()
                ]
                found = [
                    normalize(x) for x in shows if x and x.get("language") == "English"
                ]
            rows = sorted(
                {x["id"]: x for x in found}.values(),
                key=lambda x: (x.get("date") or "", x.get("title") or ""),
                reverse=True,
            )
            with db(state) as c:
                c.execute(
                    "insert or replace into actor_credits values(?,?,?,?)",
                    (kind, ident, time.time(), json.dumps(rows)),
                )
        except (ValueError, requests.RequestException):
            if rows is None:
                raise ValueError(
                    "Actor credits temporarily unavailable. Try again."
                ) from None
    # Recheck the language constraint even on cached rows.
    rows = [
        x
        for x in rows
        if (
            x.get("original_language") == "en"
            if kind in ("movie", "tmdb-tv")
            else x.get("language") == "English"
        )
    ]
    if sort not in ("default", "newest", "oldest"):
        raise ValueError("Invalid discovery sort")
    if sort != "default":
        rows = _sort_dated_rows(rows, sort)
    size = 20 if kind == "movie" else 36
    page_rows = rows[(page - 1) * size : page * size]
    if kind == "tv":
        with db(state) as c:
            page_rows = cached_tv_ratings(c, page_rows)
    return enrich_tv_status(
        state,
        {
            "configured": True,
            "rows": page_rows,
            "total": len(rows),
        },
    )
