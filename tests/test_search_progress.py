import unittest
from unittest.mock import patch
import server


class SearchProgressTests(unittest.TestCase):
    def test_safe_status(self):
        for status, phase in [
            ("queued", "queued"),
            ("started", "searching"),
            ("completed", "completed"),
            ("failed", "failed"),
            ("aborted", "failed"),
            ("other", "unknown"),
        ]:
            with self.subTest(status=status):
                row = dict(
                    name="SeriesSearch",
                    id=21,
                    status=status,
                    message="Series search completed. 3 reports downloaded. SECRET",
                    body={"apiKey": "SECRET"},
                )
                self.assertEqual(
                    server.search_command_status("sonarr", row),
                    {
                        "id": 21,
                        "phase": phase,
                        "reports": 3 if phase == "completed" else None,
                    },
                )

    def test_zero_and_unknown_count(self):
        row = dict(
            name="EpisodeSearch",
            id=1,
            status="completed",
            message="Episode search completed. 0 reports downloaded.",
        )
        self.assertEqual(server.search_command_status("sonarr", row)["reports"], 0)
        row["message"] = "Search complete"
        self.assertIsNone(server.search_command_status("sonarr", row)["reports"])

    def test_wrong_command_rejected(self):
        for row in [
            dict(name="RefreshSeries", id=2),
            dict(name="MoviesSearch", id=2),
            dict(name="SeriesSearch", id=-1),
        ]:
            with self.assertRaises(ValueError):
                server.search_command_status("sonarr", row)

    def test_scoped_request(self):
        for service, kind, args, body in [
            ("sonarr", "series", {}, {"name": "SeriesSearch", "seriesId": 22}),
            (
                "sonarr",
                "season",
                {"season": 1},
                {"name": "SeasonSearch", "seriesId": 22, "seasonNumber": 1},
            ),
            ("sonarr", "episode", {}, {"name": "EpisodeSearch", "episodeIds": [22]}),
            ("radarr", "movie", {}, {"name": "MoviesSearch", "movieIds": [22]}),
        ]:
            with self.subTest(kind=kind), patch("server.arr") as arr:
                arr.side_effect = [
                    {"seasons": [{"seasonNumber": 1}]},
                    {"id": 123, "name": body["name"], "status": "queued"},
                ]
                row = server.action(
                    dict(
                        service=service, action="auto-search", kind=kind, id=22, **args
                    )
                )
                arr.assert_called_with(service, "command", method="POST", body=body)
                self.assertEqual(
                    server.search_command_status(service, row),
                    dict(id=123, phase="queued", reports=None),
                )
