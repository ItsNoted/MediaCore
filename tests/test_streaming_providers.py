import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from streaming_providers import PROVIDERS, discover_provider


class ProviderTests(unittest.TestCase):
    def test_exact_language_and_subscription_selection(self):
        for kind in ("tv", "movie"):
            for provider, (label, ids) in PROVIDERS.items():
                with self.subTest(kind=kind, provider=provider):
                    title_key = "name" if kind == "tv" else "title"

                    def call(key, path, params):
                        self.assertEqual(path, "/discover/" + kind)
                        self.assertEqual(params["watch_region"], "US")
                        self.assertEqual(
                            params["with_watch_providers"], "|".join(map(str, ids))
                        )
                        self.assertEqual(params["with_original_language"], "en")
                        self.assertEqual(
                            params["with_watch_monetization_types"], "flatrate|ads"
                        )
                        return {
                            "total_pages": 2,
                            "results": [
                                {
                                    "id": 1,
                                    title_key: "English",
                                    "original_language": "en",
                                },
                                {
                                    "id": 2,
                                    title_key: "Foreign",
                                    "original_language": "ja",
                                },
                                {"id": 3, title_key: "Unknown"},
                            ],
                        }

                    result = discover_provider(
                        "fake", call, kind, provider, "popular", "", 1
                    )
                    self.assertEqual([x["id"] for x in result["rows"]], [1])
                    self.assertEqual(
                        result["rows"][0]["sourceKind"],
                        "tmdb-tv" if kind == "tv" else "movie",
                    )
                    self.assertEqual(result["providerLabel"], label)
                    self.assertEqual(result["pageSize"], 20)

    def test_reject_invalid(self):
        with self.assertRaises(ValueError):
            discover_provider("fake", None, "movie", "unexpected", "popular", "", 1)


if __name__ == "__main__":
    unittest.main()
