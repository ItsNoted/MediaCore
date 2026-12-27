import html
import datetime as dt, json, pathlib, sqlite3, threading, time, re, os, requests, tempfile

_LOCK = threading.Lock()
_WORK = {}
_MOVIES = {}
_TV_GENRES = {}
_BASE = "https://api.tvmaze.com"
_TMDB = "https://api.themoviedb.org/3"
_ENGLISH_SQL = "json_extract(data, '$.language') = 'English'"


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


def discover(state, q):
    kind = q.get("kind", ["tv"])[0]
    mode = q.get("mode", ["popular"])[0]
    network = q.get("network", [""])[0][:160]
    term = q.get("q", [""])[0][:100]
    genre = q.get("genre", [""])[0][:100]
    try:
        page = max(1, min(10000, int(q.get("page", ["1"])[0])))
    except ValueError:
        raise ValueError("Invalid page")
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
        cache = (str(state), mode, page, term, genre)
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
        if genre:
            path = "/discover/movie"
            params = {
                "page": page,
                "with_genres": genre,
                "include_adult": "false",
                "sort_by": "popularity.desc",
                "with_original_language": "en",
            }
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
        clause = " where " + " and ".join(where) if where else ""
        order = (
            "premiered asc, weight desc"
            if mode == "upcoming"
            else "weight desc, title asc"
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
            "rows": [json.loads(x[0]) for x in rows],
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
        kind not in ("tv", "movie")
        or type(ident) is not int
        or not 0 < ident < 100000000
    ):
        raise ValueError("Invalid title")
    if kind == "movie" and not keypath(state).is_file():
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
        and time.time() - cached[0] < 86400 * 7
        and "cast" in cached_data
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
                params={"embed": "cast"},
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
            cast = (x.get("_embedded") or {}).get("cast", [])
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
                "/movie/" + str(ident),
                {"language": "en-US", "append_to_response": "credits"},
            )
            result = dict(
                id=ident,
                title=x.get("title"),
                original_language=x.get("original_language"),
                year=(x.get("release_date") or "")[:4],
                date=x.get("release_date"),
                genres=[g["name"] for g in x.get("genres", [])],
                summary=clean(x.get("overview")),
                rating=x.get("vote_average") if x.get("vote_count") else None,
                runtime=x.get("runtime"),
                status=x.get("status"),
                poster=(
                    "https://image.tmdb.org/t/p/w342" + x["poster_path"]
                    if x.get("poster_path")
                    else None
                ),
                url="https://www.themoviedb.org/movie/" + str(ident),
            )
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


def actor_credits(state, kind, ident, page=1):
    """Provider person IDs are authoritative. Fetch filmography once, filter English and cache."""
    if (
        kind not in ("tv", "movie")
        or type(ident) is not int
        or not 0 < ident < 100000000
        or type(page) is not int
        or page < 1
    ):
        raise ValueError("Invalid actor or page")
    if kind == "movie" and not keypath(state).is_file():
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
            if kind == "movie":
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
            if kind == "movie"
            else x.get("language") == "English"
        )
    ]
    size = 20 if kind == "movie" else 36
    return {
        "configured": True,
        "rows": rows[(page - 1) * size : page * size],
        "total": len(rows),
    }
