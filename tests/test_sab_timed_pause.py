import unittest
from unittest.mock import patch
import server


class TimedPauseTests(unittest.TestCase):
    def test_native_timer(self):
        with patch(
            "server.sab", side_effect=[{"queue": {"paused": False}}, {"status": True}]
        ) as sab:
            self.assertEqual(
                server.action({"service": "sabnzbd", "action": "pause-30"}),
                {"status": True},
            )
            sab.assert_called_with("config", name="set_pause", value=30)

    def test_never_override_existing_pause(self):
        with patch("server.sab", return_value={"queue": {"paused": True}}) as sab:
            self.assertEqual(
                server.action({"service": "sabnzbd", "action": "pause-30"}),
                {"status": False},
            )
            sab.assert_called_once_with("queue", limit=1)

    def test_countdown_in_queue(self):
        with patch(
            "server.sab",
            return_value={"queue": {"paused": True, "pause_int": "29:55", "slots": []}},
        ):
            result = server.sab_queue()
            self.assertTrue(result["paused"])
            self.assertEqual(result["pause_int"], "29:55")
