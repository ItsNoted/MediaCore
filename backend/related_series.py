"""Cached, on-demand related TV series. No per-card provider requests."""
import json
import threading
import time
import discover
import trailers
from streaming_providers import tmdb_row

_TTL = 7 * 86400
_RETRY = 300
_LOCK = threading.Lock()
_PENDING = {}
_FAILED = {}
_LIMIT = 12

def _table(c):
    c.execute("create table if not exists related_series(source text,id integer,checked real,data text,primary key(source,id))")

def _get(state, source, ident):
    with discover.db(state) as c:
        _table(c)
        row = c.execute("select checked,data from related_series where source=? and id=?", (source,ident)).fetchone()
    return (row[0],json.loads(row[1])) if row else (0,None)

def _save(state, source, ident, rows):
    with discover.db(state) as c:
        _table(c)
        c.execute("insert or replace into related_series values(?,?,?,?)", (source,ident,time.time(),json.dumps(rows)))

def lookup(state, source, ident):
    if source not in ("tvdb","tvmaze","tmdb") or not trailers._valid_id(ident):
        raise ValueError("Invalid related series source")
    keypath = discover.keypath(state)
    if not keypath.is_file():
        return {"configured":False,"rows":[]}
    checked,cached = _get(state,source,ident)
    if cached is not None and time.time()-checked < _TTL:
        return {"configured":True,"rows":cached}
    k=(str(state),source,ident)
    with _LOCK:
        now=time.monotonic()
        if len(_FAILED)>512:
            for expired in [x for x,t in _FAILED.items() if t<=now]:
                _FAILED.pop(expired,None)
        if _FAILED.get(k,0)>now:
            return {"configured":True,"rows":cached or [],"unavailable":True}
        pending=_PENDING.get(k)
        if pending is None:
            pending=threading.Event()
            _PENDING[k]=pending
            owner=True
        else:
            owner=False
    if not owner:
        pending.wait(20)
        _,rows=_get(state,source,ident)
        return {"configured":True,"rows":rows or [],"unavailable":rows is None}
    try:
        key=keypath.read_text().strip()
        # Prefer the authoritative indexed TVDB ID for TVmaze cards.
        resolved_source,resolved_id=source,ident
        if source=="tvmaze":
            with discover.db(state) as c:
                row=c.execute("select json_extract(data,'$.tvdbId') from shows where id=?", (ident,)).fetchone()
            if row and trailers._valid_id(row[0]):
                resolved_source,resolved_id="tvdb",row[0]
        media=trailers._resolve(key,"tv",resolved_source,resolved_id)
        if not media and source=="tvmaze" and resolved_source!="tvmaze":
            media=trailers._resolve(key,"tv","tvmaze",ident)
        if not media:
            _save(state,source,ident,[])
            return {"configured":True,"rows":[]}
        tmdb_id=media["id"]
        if source!="tmdb":
            checked2,cached2=_get(state,"tmdb",tmdb_id)
            if cached2 is not None and time.time()-checked2<_TTL:
                _save(state,source,ident,cached2)
                return {"configured":True,"rows":cached2}
        rows=[]
        seen={tmdb_id}
        for route in ("recommendations","similar"):
            try:
                response=discover.tmdb_call(key,f"/tv/{tmdb_id}/{route}",{"language":"en-US","page":1})
            except (ValueError, OSError):
                if rows:
                    break
                raise
            for x in response.get("results",[]):
                if not isinstance(x,dict) or not trailers._valid_id(x.get("id")) or x["id"] in seen:
                    continue
                row=tmdb_row(x,"tv")
                if row and row.get("poster"):
                    rows.append(row)
                    seen.add(x["id"])
                    if len(rows)>=_LIMIT:
                        break
            if len(rows)>=_LIMIT:
                break
        _save(state,"tmdb",tmdb_id,rows)
        if source!="tmdb": _save(state,source,ident,rows)
        return {"configured":True,"rows":rows}
    except (ValueError,OSError,KeyError,TypeError):
        with _LOCK:
            _FAILED[k]=time.monotonic()+_RETRY
        return {"configured":True,"rows":cached or [],"unavailable":True}
    finally:
        with _LOCK:
            _PENDING.pop(k,None)
            pending.set()
