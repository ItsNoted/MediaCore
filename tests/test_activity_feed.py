import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock
import sqlite3
from activity_feed import recent_activity


class ActivityTests(unittest.TestCase):
    def test_bounded_history_and_saved_completion(self):
        with tempfile.TemporaryDirectory() as tmp:
            state = Path(tmp)
            with sqlite3.connect(state / "notifications.sqlite3") as c:
                c.execute("CREATE TABLE events(source,ident,ts,body)")
                c.execute("INSERT INTO events VALUES('sabnzbd','same',200,'Duplicate')")
                c.execute(
                    "INSERT INTO events VALUES('sabnzbd','saved',180,'Previously completed')"
                )

            def arr(service, path, params):
                return {
                    "records": [
                        dict(
                            id=i,
                            eventType="grabbed",
                            date=f"1970-01-01T00:00:{i%60:02}Z",
                            sourceTitle="Test",
                            data={"apikey": "secret"},
                        )
                        for i in range(100)
                    ]
                }

            def sab(mode, **params):
                return {
                    "history": {
                        "slots": [
                            dict(
                                nzo_id="same",
                                status="Completed",
                                completed=200,
                                name="Native",
                            )
                        ]
                    }
                }

            result = recent_activity(state, arr, sab)
            self.assertEqual(len(result["events"]), 100)
            self.assertEqual(result["events"][0]["title"], "Native")
            self.assertEqual(result["events"][1]["title"], "Previously completed")
            self.assertEqual(
                len([x for x in result["events"] if x["id"] == "sabnzbd:same"]), 1
            )
            self.assertNotIn("secret", str(result))

    def test_partial_and_real_dates(self):
        with tempfile.TemporaryDirectory() as tmp:

            def arr(service, path, params):
                if service == "radarr":
                    raise RuntimeError("SECRET")
                return {
                    "records": [
                        dict(
                            id=1,
                            eventType="downloadFolderImported",
                            date="2026-12-28T10:00:00Z",
                            series={"title": "TV", "year": 2024},
                            episode={"seasonNumber": 1, "episodeNumber": 4},
                        ),
                        dict(id=2, eventType="grabbed", date="invalid"),
                        dict(
                            id=3,
                            eventType="movieFileDeleted",
                            date="2026-12-28T09:00:00Z",
                        ),
                    ]
                }

            sab = Mock(side_effect=RuntimeError("SECRET"))
            result = recent_activity(Path(tmp), arr, sab)
            self.assertEqual(result["unavailable"], ["radarr", "sabnzbd"])
            self.assertEqual(
                [x["kind"] for x in result["events"]], ["imported", "removed"]
            )
            self.assertEqual(result["events"][0]["title"], "TV (2024)")
            self.assertNotIn("SECRET", str(result))
