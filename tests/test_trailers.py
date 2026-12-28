import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import trailers


def video(key, name, *, language="en", official=True, type="Trailer", site="YouTube"):
    return dict(
        key=key,
        name=name,
        iso_639_1=language,
        official=official,
        type=type,
        site=site,
        published_at="2026-01-01",
    )


class TestTrailers(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.state = Path(self.temp.name)

    def tearDown(self):
        self.temp.cleanup()

    def configure(self):
        (self.state / "discover-tmdb.key").write_text("test-secret")

    def test_no_key_no_metadata_calls(self):
        with patch("trailers.discover.tmdb_call") as tmdb, patch(
            "trailers.requests.get"
        ) as tvmaze:
            self.assertEqual(
                trailers.lookup(self.state, "tv", "tvmaze", 23),
                {"configured": False, "trailer": None},
            )
            tmdb.assert_not_called()
            tvmaze.assert_not_called()

    def test_official_english_trailer_preferred_and_sanitized(self):
        self.configure()
        rows = [
            video("bad/unsafe", "Invalid"),
            video("abcdefghijk", "Unofficial", official=False),
            video("lmnopqrstuv", "Official English"),
            video("cdefghijklm", "French trailer", language="fr"),
            video("nopqrstuvwx", "English teaser", type="Teaser"),
            video("bcdefghijkl", "Vimeo", site="Vimeo"),
        ]
        with patch(
            "trailers.discover.tmdb_call", return_value={"results": rows}
        ) as tmdb:
            result = trailers.lookup(self.state, "movie", "tmdb", 550)
            self.assertEqual(
                result["trailer"],
                dict(
                    key="lmnopqrstuv",
                    name="Official English",
                    official=True,
                    type="Trailer",
                    language="en",
                ),
            )
            tmdb.assert_called_once_with(
                "test-secret", "/movie/550/videos", {"language": "en-US"}
            )
            self.assertNotIn("test-secret", str(result))

    def test_tvdb_mapping_uses_exact_tv_results(self):
        self.configure()
        with patch(
            "trailers.discover.tmdb_call",
            side_effect=[
                {
                    "movie_results": [{"id": 999}],
                    "tv_results": [{"id": 1396, "original_language": "en"}],
                },
                {"results": [video("abcdefghijk", "Trailer")]},
            ],
        ) as tmdb:
            result = trailers.lookup(self.state, "tv", "tvdb", 81189)
            self.assertEqual(result["trailer"]["key"], "abcdefghijk")
            self.assertEqual(tmdb.call_args_list[0].args[1], "/find/81189")
            self.assertEqual(
                tmdb.call_args_list[0].args[2]["external_source"], "tvdb_id"
            )
            self.assertEqual(tmdb.call_args_list[1].args[1], "/tv/1396/videos")

    def test_provider_tmdb_tv_does_not_query_tvmaze_or_movie(self):
        self.configure()
        with patch("trailers.requests.get") as tvmaze, patch(
            "trailers.discover.tmdb_call",
            return_value={"results": [video("abcdefghijk", "Trailer")]},
        ) as tmdb:
            self.assertTrue(trailers.lookup(self.state, "tv", "tmdb", 1396)["trailer"])
            tvmaze.assert_not_called()
            tmdb.assert_called_once_with(
                "test-secret", "/tv/1396/videos", {"language": "en-US"}
            )

    def test_tvmaze_falls_back_to_exact_imdb(self):
        self.configure()
        response = Mock(status_code=200, ok=True)
        response.json.return_value = {
            "externals": {"thetvdb": None, "imdb": "tt1234567"}
        }
        with patch("trailers.requests.get", return_value=response) as tvmaze, patch(
            "trailers.discover.tmdb_call",
            side_effect=[
                {"tv_results": [{"id": 42, "original_language": "en"}]},
                {"results": [video("abcdefghijk", "Trailer")]},
            ],
        ) as tmdb:
            self.assertTrue(trailers.lookup(self.state, "tv", "tvmaze", 232)["trailer"])
            self.assertIn("/shows/232", tvmaze.call_args.args[0])
            self.assertEqual(tmdb.call_args_list[0].args[1], "/find/tt1234567")
            self.assertEqual(
                tmdb.call_args_list[0].args[2]["external_source"], "imdb_id"
            )

    def test_ambiguous_external_mapping_never_guesses(self):
        self.configure()
        with patch(
            "trailers.discover.tmdb_call",
            return_value={"tv_results": [{"id": 1}, {"id": 2}]},
        ) as tmdb:
            self.assertIsNone(
                trailers.lookup(self.state, "tv", "tvdb", 81189)["trailer"]
            )
            self.assertEqual(tmdb.call_count, 1)

    def test_original_language_fallback(self):
        self.configure()
        with patch(
            "trailers.discover.tmdb_call",
            side_effect=[
                {"tv_results": [{"id": 421, "original_language": "es"}]},
                {"results": []},
                {"results": [video("abcdefghijk", "Tráiler", language="es")]},
            ],
        ) as tmdb:
            result = trailers.lookup(self.state, "tv", "tvdb", 420039)
            self.assertEqual(result["trailer"]["language"], "es")
            self.assertEqual(tmdb.call_args_list[-1].args[2], {"language": "es"})

    def test_teaser_remains_when_optional_fallback_fails(self):
        self.configure()
        with patch(
            "trailers.discover.tmdb_call",
            side_effect=[
                {"results": [video("abcdefghijk", "Teaser", type="Teaser")]},
                ValueError("unavailable"),
            ],
        ):
            result = trailers.lookup(self.state, "movie", "tmdb", 550)
            self.assertEqual(result["trailer"]["type"], "Teaser")

    def test_no_trailer(self):
        self.configure()
        with patch(
            "trailers.discover.tmdb_call",
            side_effect=[
                {"results": [video("bad/key", "Invalid")]},
                {"original_language": "en"},
            ],
        ):
            self.assertIsNone(
                trailers.lookup(self.state, "movie", "tmdb", 550)["trailer"]
            )

    def test_network_failure_redacts_configuration(self):
        self.configure()
        with patch(
            "trailers.discover.tmdb_call", side_effect=ValueError("test-secret")
        ):
            with self.assertRaisesRegex(
                ValueError, "Trailer metadata is temporarily unavailable"
            ) as result:
                trailers.lookup(self.state, "movie", "tmdb", 550)
            self.assertNotIn("test-secret", str(result.exception))

    def test_invalid_id_sources(self):
        with patch("trailers.discover.tmdb_call") as tmdb:
            for kind, source, ident in [
                ("movie", "tvmaze", 1),
                ("tv", "tvdb", 0),
                ("tv", "bad", 1),
                ("person", "tmdb", 1),
            ]:
                with self.assertRaisesRegex(ValueError, "Invalid trailer source"):
                    trailers.lookup(self.state, kind, source, ident)
            tmdb.assert_not_called()


if __name__ == "__main__":
    unittest.main()
