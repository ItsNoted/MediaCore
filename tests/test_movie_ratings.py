import unittest
from unittest.mock import patch
import server


class MovieRatingsTests(unittest.TestCase):
    def test_radarr_movie_detail_includes_real_rating_and_certification(self):
        row = {"id": 1, "title": "Fixture", "certification": "PG-13", "ratings": {
            "imdb": {"value": 7.86, "votes": 100},
            "tmdb": {"value": 8.1, "votes": 42},
        }}
        with patch("server.arr", side_effect=[row, [], []]) as arr:
            detail = server.media_detail("radarr", 1)
        self.assertEqual(detail["certification"], "PG-13")
        self.assertEqual(detail["movieRating"], {"source": "IMDb", "value": 7.9})
        self.assertEqual(arr.call_count, 3)

    def test_fallback_missing_and_series(self):
        row = {"id": 1, "ratings": {"imdb": {"value": 0, "votes": 0},
                                   "tmdb": {"value": 8.23, "votes": 2}}}
        self.assertEqual(server.library_row(row, "radarr")["movieRating"],
                         {"source": "TMDB", "value": 8.2})
        self.assertNotIn("movieRating", server.library_row(row, "sonarr"))
        for bad in (None, {}, {"imdb": {"value": 15, "votes": 8}},
                    {"imdb": {"value": True, "votes": 8}},
                    {"imdb": {"value": 8, "votes": 0}}):
            self.assertNotIn("movieRating", server.library_row({"id": 1, "ratings": bad}, "radarr"))
