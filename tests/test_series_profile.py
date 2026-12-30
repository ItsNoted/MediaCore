import unittest
import json
import threading
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from unittest.mock import patch, call
import server

class SeriesProfileTests(unittest.TestCase):
    request = dict(service="sonarr", action="set-series-profile", id=9,
                   externalId=111, expectedQualityProfileId=1, qualityProfileId=2)
    row = dict(id=9, tvdbId=111, qualityProfileId=1, monitored=True, path="/library/series",
               seasons=[{"seasonNumber": 1, "monitored": False}], tags=[4])
    profiles = [{"id": 1, "name": "HD"}, {"id": 2, "name": "4K"}]

    def test_write_only_selected_series_profile_and_verify(self):
        changed = {**self.row, "qualityProfileId": 2}
        with patch("server.arr", side_effect=[self.row, self.profiles, changed, changed]) as arr:
            self.assertEqual(server.action(self.request),
                             {"ok": True, "qualityProfileId": 2, "profile": "4K"})
            self.assertEqual(arr.call_args_list, [
                call("sonarr", "series/9"),
                call("sonarr", "qualityprofile"),
                call("sonarr", "series/9", method="PUT", body=changed),
                call("sonarr", "series/9"),
            ])
            self.assertEqual(self.row["qualityProfileId"], 1)

    def test_reject_invalid_ids_or_service(self):
        for patch_fields in ({"service": "radarr"}, {"externalId": True},
                             {"qualityProfileId": "2"}, {"expectedQualityProfileId": 0}):
            with self.subTest(patch_fields=patch_fields), patch("server.arr") as arr:
                with self.assertRaises(ValueError):
                    server.action({**self.request, **patch_fields})
                arr.assert_not_called()

    def test_reject_stale_series_or_profile(self):
        for fields in ({"id": 8}, {"tvdbId": 333}, {"qualityProfileId": 3}):
            with self.subTest(fields=fields), patch("server.arr", return_value={**self.row, **fields}) as arr:
                with self.assertRaises(ValueError):
                    server.action(self.request)
                arr.assert_called_once_with("sonarr", "series/9")

    def test_reject_unknown_profile(self):
        with patch("server.arr", side_effect=[self.row, self.profiles[:1]]) as arr:
            with self.assertRaises(ValueError):
                server.action(self.request)
            self.assertEqual(arr.call_count, 2)

    def test_no_op_with_current_profile(self):
        with patch("server.arr", side_effect=[self.row, self.profiles]) as arr:
            result=server.action({**self.request, "qualityProfileId": 1})
            self.assertEqual(result, {"ok": True, "qualityProfileId": 1, "profile": "HD"})
            self.assertEqual(arr.call_count, 2)

    def test_unconfirmed_upstream_change(self):
        with patch("server.arr", side_effect=[self.row, self.profiles, {}, self.row]):
            with self.assertRaises(RuntimeError):
                server.action(self.request)

    def post_profile(self, request):
        # Exercise the real authenticated POST handler and serialized JSON
        # envelope using an isolated loopback server and mocked Sonarr.
        with patch.object(server.Handler, "allowed", return_value=True), \
             patch("server.valid_token", return_value=True), \
             patch("server.onboarding.required", return_value=False):
            with server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler) as httpd:
                thread = threading.Thread(target=httpd.serve_forever, daemon=True)
                thread.start()
                base = f"http://127.0.0.1:{httpd.server_port}"
                try:
                    req = Request(base + "/api/action", data=json.dumps(request).encode(),
                                  headers={"Content-Type": "application/json", "Origin": base})
                    try:
                        with urlopen(req, timeout=5) as response:
                            return response.status, json.load(response)
                    except HTTPError as exc:
                        return exc.code, json.load(exc)
                finally:
                    httpd.shutdown()
                    thread.join()

    def test_http_confirmation_carries_saved_profile(self):
        changed = {**self.row, "qualityProfileId": 2}
        with patch("server.arr", side_effect=[self.row, self.profiles, changed, changed]) as arr:
            status, body = self.post_profile(self.request)
            self.assertEqual(status, 200)
            self.assertEqual(body, {"ok": True, "qualityProfileId": 2, "profile": "4K"})
            self.assertEqual(arr.call_count, 4)

    def test_http_rejects_stale_profile_with_clear_error(self):
        with patch("server.arr", return_value={**self.row, "qualityProfileId": 3}) as arr:
            status, body = self.post_profile(self.request)
            self.assertEqual(status, 400)
            self.assertIn("Quality profile changed", body["error"])
            arr.assert_called_once_with("sonarr", "series/9")

    def test_detail_includes_only_profile_id_and_name(self):
        with patch("server.arr", side_effect=[self.row, [{**p, "items": []} for p in self.profiles], [], []]):
            detail=server.media_detail("sonarr", 9)
            self.assertEqual(detail["profiles"],self.profiles)
            self.assertEqual(detail["profile"],"HD")
            self.assertEqual(detail["qualityProfileId"],1)

if __name__ == "__main__":
    unittest.main()
