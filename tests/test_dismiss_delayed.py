import unittest
from unittest.mock import patch
import server

class DismissDelayedTests(unittest.TestCase):
    row = {"id": 22, "title": "Example", "status": "delay", "downloadId": None}
    payload = {"service": "sonarr", "action": "dismiss-delayed", "id": 22,
               "title": "Example", "confirmed": True}

    def test_pending_release_only(self):
        for service in ("sonarr", "radarr"):
            with self.subTest(service=service), patch("server.arr") as arr:
                arr.side_effect = [{"records": [self.row]}, {"ok": True}]
                self.assertEqual(server.action({**self.payload, "service": service}), {"ok": True})
                arr.assert_called_with(service, "queue/22", method="DELETE", params={
                    "removeFromClient": "false", "blocklist": "false",
                    "skipRedownload": "true", "changeCategory": "false"})

    def test_stale_or_active_item_not_removed(self):
        for changed in ({"status": "downloading"}, {"downloadId": "grabbed"},
                        {"title": "Other"}, {"id": 99}):
            with patch("server.arr", return_value={"records": [{**self.row, **changed}]}) as arr:
                with self.assertRaises(ValueError):
                    server.action(self.payload)
                arr.assert_called_once()
    def test_confirmation_required(self):
        with patch("server.arr") as arr:
            with self.assertRaises(ValueError):
                server.action({**self.payload, "confirmed": False})
            arr.assert_not_called()
