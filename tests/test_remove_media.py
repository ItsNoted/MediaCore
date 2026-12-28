import unittest
from unittest.mock import Mock, patch
import server


class RemoveMediaTests(unittest.TestCase):
    def test_explicit_choice_and_confirmed_identity(self):
        for service, typ, key, exclusion in [
            ("sonarr", "series", "tvdbId", "addImportListExclusion"),
            ("radarr", "movie", "tmdbId", "addImportExclusion"),
        ]:
            for delete in [False, True]:
                with self.subTest(service=service, delete=delete), patch(
                    "server.arr"
                ) as arr:
                    arr.side_effect = [{"id": 22, key: 55}, {"ok": True}]
                    result = server.action(
                        dict(
                            service=service,
                            action="remove-media",
                            id=22,
                            externalId=55,
                            confirmed=True,
                            deleteFiles=delete,
                        )
                    )
                    self.assertEqual(result, {"ok": True})
                    arr.assert_called_with(
                        service,
                        f"{typ}/22",
                        method="DELETE",
                        params={"deleteFiles": str(delete).lower(), exclusion: "false"},
                        timeout=60,
                    )

    def test_missing_and_non_boolean_choices_never_delete(self):
        base = dict(
            service="sonarr",
            action="remove-media",
            id=22,
            externalId=55,
            confirmed=True,
            deleteFiles=False,
        )
        for overrides in [
            {"deleteFiles": None},
            {"deleteFiles": "false"},
            {"confirmed": False},
            {"confirmed": "true"},
            {"externalId": None},
            {"externalId": 0},
        ]:
            with self.subTest(overrides=overrides), patch("server.arr") as arr:
                with self.assertRaises(ValueError):
                    server.action({**base, **overrides})
                arr.assert_not_called()

    def test_identity_mismatch_never_deletes(self):
        with patch("server.arr", return_value={"id": 22, "tvdbId": 999}) as arr:
            with self.assertRaises(ValueError):
                server.action(
                    dict(
                        service="sonarr",
                        action="remove-media",
                        id=22,
                        externalId=55,
                        confirmed=True,
                        deleteFiles=True,
                    )
                )
            arr.assert_called_once_with("sonarr", "series/22")

    def test_empty_delete_success_is_accepted(self):
        for status in (200, 204):
            with patch(
                "server.config.service_url", return_value="http://example.invalid"
            ), patch("server.arr_key", return_value="fake"), patch(
                "server.requests.request",
                return_value=Mock(status_code=status, content=b""),
            ):
                self.assertEqual(
                    server.arr("sonarr", "series/22", method="DELETE"), {"ok": True}
                )
