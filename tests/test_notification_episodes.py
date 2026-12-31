import tempfile
import unittest
from pathlib import Path

import notifications


SERIES = {"id": 1, "title": "Example Show", "year": 2024}
MOVIE = {"id": 2, "title": "Example Movie", "year": 2026}


def episode(number, season=2, title=None):
    return {"seasonNumber": season, "episodeNumber": number, "title": title}


def row(ident, ep, event="grabbed", download="grab-one"):
    return {
        "id": ident, "date": "2026-12-31T12:00:00Z", "series": SERIES,
        "episode": ep, "downloadId": download, "eventType": event,
    }


def history(rows):
    def arr(service, path, params):
        if service == "radarr":
            return {"records": [], "totalRecords": 0}
        start = (params["page"] - 1) * 100
        return {"records": rows[start:start + 100], "totalRecords": len(rows)}
    return arr


class NotificationEpisodes(unittest.TestCase):
    def collect(self, rows, source="sonarr-grab"):
        return notifications.collect(source, 1, history(rows), None)

    def test_single_grab_with_download_id_keeps_details(self):
        events = self.collect([row(1, episode(4, title="The Beginning"))])
        self.assertEqual(len(events), 1)
        self.assertEqual(events[0][0], "grab-one")
        self.assertEqual(events[0][2:], ("Snatched", "Example Show (2024) · S02E04 · The Beginning"))

    def test_multi_episode_download_single_alert(self):
        rows = [row(i, episode(i)) for i in range(1, 8)]
        rows += [row(20, episode(1, season=3)), row(21, episode(4))]
        events = self.collect(rows)
        self.assertEqual(len(events), 1)
        self.assertEqual(events[0][3], "Example Show (2024) · S02E01–E07, S03E01")

    def test_pagination_and_distinct_grabs(self):
        rows = [row(i, episode(i)) for i in range(1, 102)]
        rows += [row(102, episode(8, title="Different"), download="other")]
        events = {x[0]: x[3] for x in self.collect(rows)}
        self.assertEqual(events["grab-one"], "Example Show (2024) · S02E01–E101")
        self.assertIn("S02E08 · Different", events["other"])

    def test_import_special_and_missing_episode(self):
        rows = [row(1, episode(5, season=0, title="Special"), "downloadFolderImported"),
                row(2, None, "downloadFolderImported")]
        events = self.collect(rows, "sonarr")
        self.assertEqual(events[0][2:], ("Added to library", "Example Show (2024) · S00E05 · Special"))
        self.assertIn("Episode details unavailable", events[1][3])
        self.assertNotIn("S00E00", events[1][3])

    def test_grab_without_download_id(self):
        events = self.collect([row(8, episode(7, title="Later"), download=None)])
        self.assertEqual(events[0][0], "8")
        self.assertIn("S02E07 · Later", events[0][3])

    def test_completed_enrichment_and_outbox(self):
        rows = [row(1, episode(4, title="The Beginning"))]
        with tempfile.TemporaryDirectory() as path:
            state = Path(path)
            with notifications.db(state) as c:
                c.execute("INSERT INTO events VALUES (?,?,?,?,?,?)",
                          ("sabnzbd", "grab-one", 1, "Download completed", "filename", "pending"))
            sent = []
            notifications.drain(state, publisher=lambda *data: sent.append(data), arr=history(rows))
            notifications.drain(state, publisher=lambda *data: sent.append(data), arr=history(rows))
            self.assertEqual(sent, [("Download completed", "Example Show (2024) · S02E04 · The Beginning")])
        pack = [row(i, episode(i)) for i in range(1, 8)]
        self.assertEqual(notifications.resolve_sab_title(history(pack), "grab-one"),
                         "Example Show (2024) · S02E01–E07")

    def test_movie_grab_unchanged(self):
        def arr(service, path, params):
            return {"records": [{"id": 1, "date": "2026-12-31T12:00:00Z",
                                  "eventType": "grabbed", "movie": MOVIE,
                                  "downloadId": "movie"}], "totalRecords": 1}
        self.assertEqual(notifications.collect("radarr-grab", 1, arr, None)[0][2:],
                         ("Snatched", "Example Movie (2026)"))


if __name__ == "__main__":
    unittest.main()
