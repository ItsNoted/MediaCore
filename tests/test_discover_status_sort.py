import tempfile
import time
import unittest
from unittest.mock import patch
import discover
from streaming_providers import discover_provider


class InlinePool:
    def submit(self, fn, *args):
        fn(*args)


class DiscoverStatusSortTests(unittest.TestCase):
    def test_provider_statuses_are_exact_and_cached(self):
        with tempfile.TemporaryDirectory() as state:
            discover.keypath(state).write_text("not-a-real-key")
            rows = {
                "rows": [
                    {"id": 11, "sourceKind": "tmdb-tv"},
                    {"id": 12, "sourceKind": "tmdb-tv"},
                    {"id": 13, "sourceKind": "tmdb-tv"},
                    {"id": 14, "sourceKind": "movie"},
                ]
            }

            def lookup(key, path, params):
                ident = int(path.rsplit("/", 1)[1])
                if ident == 13:
                    raise ValueError("temporary failure")
                return {
                    "id": ident,
                    "original_language": "en",
                    "status": "Returning Series" if ident == 11 else "Ended",
                }

            with patch.object(discover, "_STATUS_POOL", InlinePool()), patch.object(
                discover, "tmdb_call", side_effect=lookup
            ) as api:
                first = discover.enrich_tv_status(state, rows)
                self.assertNotIn("status", first["rows"][0])
                second = discover.enrich_tv_status(state, rows)
                self.assertEqual(second["rows"][0]["status"], "Returning Series")
                self.assertEqual(second["rows"][1]["status"], "Ended")
                self.assertNotIn("status", second["rows"][2])
                self.assertNotIn("status", second["rows"][3])
                self.assertEqual(api.call_count, 3)
                # No provider API call for a native TVmaze row.
                discover.enrich_tv_status(
                    state, {"rows": [{"id": 9, "status": "Running"}]}
                )
                self.assertEqual(api.call_count, 3)

    def test_preview_status_avoids_duplicate_provider_call(self):
        import json

        with tempfile.TemporaryDirectory() as state:
            discover.keypath(state).write_text("not-a-real-key")
            with discover.db(state) as c:
                discover._status_table(c)
                c.execute(
                    "insert into title_preview values(?,?,?,?)",
                    (
                        "tmdb-tv",
                        21,
                        time.time(),
                        json.dumps({"original_language": "en", "status": "Ended"}),
                    ),
                )
            with patch.object(discover, "_STATUS_POOL") as pool:
                result = discover.enrich_tv_status(
                    state, {"rows": [{"id": 21, "sourceKind": "tmdb-tv"}]}
                )
                self.assertEqual(result["rows"][0]["status"], "Ended")
                pool.submit.assert_not_called()

    def test_tv_full_catalog_sort(self):
        with tempfile.TemporaryDirectory() as state:
            with discover.db(state) as c:
                discover.insert(
                    c,
                    [
                        {
                            "id": 1,
                            "name": "Older",
                            "premiered": "2001-03-01",
                            "language": "English",
                            "weight": 100,
                        },
                        {
                            "id": 2,
                            "name": "Newer",
                            "premiered": "2025-04-01",
                            "language": "English",
                            "weight": 10,
                        },
                        {"id": 3, "name": "Unknown", "language": "English"},
                        {
                            "id": 4,
                            "name": "Other language",
                            "premiered": "1900-01-01",
                            "language": "Japanese",
                        },
                    ],
                )
            with patch.object(discover, "start"):
                for direction, expected in [
                    ("newest", [2, 1, 3]),
                    ("oldest", [1, 2, 3]),
                ]:
                    d = discover.discover(state, {"kind": ["tv"], "sort": [direction]})
                    self.assertEqual([x["id"] for x in d["rows"]], expected)

    def test_provider_sort_params(self):
        for kind, field in [
            ("tv", "first_air_date"),
            ("movie", "primary_release_date"),
        ]:
            for direction, suffix in [("newest", "desc"), ("oldest", "asc")]:

                def call(key, path, params):
                    self.assertEqual(params["sort_by"], field + "." + suffix)
                    self.assertEqual(params["with_original_language"], "en")
                    return {"results": []}

                discover_provider(
                    "fake", call, kind, "netflix", "popular", "", 2, direction
                )

    def test_movie_browse_sort_not_search_page(self):
        with tempfile.TemporaryDirectory() as state:
            discover.keypath(state).write_text("not-a-real-key")
            with patch.object(discover, "tmdb_call") as api:
                api.side_effect = lambda key, path, params: (
                    {"genres": []}
                    if "/genre/" in path
                    else {"results": [], "total_pages": 1}
                )
                discover.discover(state, {"kind": ["movie"], "sort": ["newest"]})
                args = api.call_args.args
                self.assertEqual(args[1], "/discover/movie")
                self.assertEqual(args[2]["sort_by"], "primary_release_date.desc")
                discover.discover(
                    state, {"kind": ["movie"], "sort": ["oldest"], "q": ["example"]}
                )
                self.assertEqual(api.call_args.args[1], "/search/movie")


if __name__ == "__main__":
    unittest.main()
