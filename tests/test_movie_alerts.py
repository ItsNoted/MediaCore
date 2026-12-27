import tempfile
from pathlib import Path
import unittest
from unittest.mock import patch
import notifications, movie_alerts

MOVIE = {
    "id": 17,
    "tmdbId": 123,
    "title": "Example",
    "year": 2026,
    "monitored": True,
    "hasFile": False,
    "isAvailable": True,
    "qualityProfileId": 7,
}
WEB = {
    "quality": {"quality": {"id": 3, "source": "webdl", "name": "WEBDL-1080p"}},
    "title": "Example.2026.WEB-DL",
    "approved": True,
    "rejected": False,
    "downloadAllowed": True,
    "rejections": [],
    "customFormatScore": 4,
}
PROFILE = {
    "items": [{"allowed": True, "items": [{"allowed": True, "quality": {"id": 3}}]}],
    "minFormatScore": 2,
}


class TestMovieAlerts(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.state = Path(self.temp.name)
        self.calls = []
        self.movie = MOVIE.copy()
        self.rows = [WEB]

    def tearDown(self):
        self.temp.cleanup()

    def arr(self, service, path, **kwargs):
        self.calls.append((service, path, kwargs))
        assert service == "radarr"
        assert kwargs.get("method", "GET") == "GET"
        if path == "movie":
            return [self.movie]
        if path == "movie/17":
            return self.movie
        if path == "qualityprofile/7":
            return PROFILE
        if path == "release":
            assert kwargs["params"] == {"movieId": 17}
            return self.rows
        raise AssertionError(path)

    def enable(self, value=True):
        prefs = notifications.settings(self.state)
        prefs["available"] = value
        notifications.save_settings(self.state, prefs)

    def run_check(self, when=100000):
        return movie_alerts.check_once(
            self.state, self.arr, notifications.db, notifications.media_name, when
        )

    def events(self):
        with notifications.db(self.state) as c:
            return [
                tuple(r)
                for r in c.execute("select source,ident,title,body,status from events")
            ]

    def test_default_off_and_old_clients(self):
        self.assertFalse(notifications.settings(self.state)["available"])
        self.run_check()
        self.assertEqual(self.calls, [])
        notifications.save_settings(
            self.state, {"downloaded": True, "imported": True, "snatched": True}
        )
        self.assertFalse(notifications.settings(self.state)["available"])

    def test_valid_durable_once(self):
        self.enable()
        self.run_check()
        self.assertEqual(
            self.events(),
            [
                (
                    "radarr-available",
                    "tmdb:123",
                    "Release Available",
                    "Example (2026) · WEBDL-1080p",
                    "pending",
                )
            ],
        )
        delivered = []
        notifications.drain(self.state, publisher=lambda *x: delivered.append(x))
        notifications.drain(self.state, publisher=lambda *x: delivered.append(x))
        self.assertEqual(len(delivered), 1)
        self.run_check(300000)
        self.assertEqual(sum(p == "release" for _, p, _ in self.calls), 1)
        self.assertEqual(self.events()[0][-1], "sent")

    def test_rejections(self):
        for overrides in (
            {"approved": False},
            {"rejected": True},
            {"temporarilyRejected": True},
            {"downloadAllowed": False},
            {"rejections": ["Not wanted"]},
            {"customFormatScore": 1},
            {"title": "Example.2026.HDCAM"},
            {"title": "Example.2026.TS"},
            {"quality": {"quality": {"id": 25, "name": "CAM", "source": "cam"}}},
            {
                "quality": {
                    "quality": {"id": 18, "name": "WEBDL-2160p", "source": "webdl"}
                }
            },
        ):
            self.assertFalse(
                movie_alerts.eligible({**WEB, **overrides}, PROFILE), overrides
            )
        self.assertFalse(
            movie_alerts.eligible(
                WEB,
                {
                    "items": [
                        {
                            "allowed": False,
                            "items": [{"allowed": True, "quality": {"id": 3}}],
                        }
                    ]
                },
            )
        )

    def test_unavailable_unmonitored_or_imported(self):
        self.enable()
        for override in (
            {"monitored": False},
            {"hasFile": True},
            {"isAvailable": False},
        ):
            self.movie = {**MOVIE, **override}
            self.run_check()
        self.assertFalse(any(p == "release" for _, p, _ in self.calls))

    def test_no_eligible_persists_delay(self):
        self.enable()
        self.rows = [{**WEB, "title": "Example.HDTS"}]
        self.run_check()
        self.rows = [WEB]
        self.run_check(100600)
        self.assertEqual(self.events(), [])
        self.run_check(186401)
        self.assertEqual(len(self.events()), 1)

    def test_disable_pending_and_no_extra_alerts(self):
        self.enable()
        self.run_check()
        self.enable(False)
        self.assertEqual(self.events()[0][-1], "disabled")
        deliveries = []
        notifications.drain(self.state, publisher=lambda *x: deliveries.append(x))
        self.assertEqual(deliveries, [])
        self.enable()
        self.run_check(186401)
        self.assertEqual(self.events()[0][-1], "pending")

    def test_failure_backoff(self):
        self.enable()
        self.rows = None
        self.run_check()
        self.rows = [WEB]
        self.run_check(100600)
        self.assertFalse(self.events())
        self.run_check(103601)
        self.assertEqual(len(self.events()), 1)


if __name__ == "__main__":
    unittest.main()
