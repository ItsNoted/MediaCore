import unittest
from unittest.mock import patch,call
import server

class DeleteEpisodeFileTests(unittest.TestCase):
    request = dict(service="sonarr", action="delete-episode-file",
                   id=21, seriesId=9, fileId=7, confirmed=True)
    episode = dict(id=21, seriesId=9, episodeFileId=7, hasFile=True)

    def test_deletes_only_current_episode_file(self):
        with patch("server.arr",side_effect=[self.episode,[self.episode],{"ok":True}]) as arr:
            self.assertEqual(server.action(self.request),{"ok":True})
            self.assertEqual(arr.call_args_list,[
                call("sonarr","episode/21"),
                call("sonarr","episode",params={"seriesId":9}),
                call("sonarr","episodefile/7",method="DELETE",timeout=60),
            ])

    def test_requires_explicit_confirmation_and_ids(self):
        for invalid in ({"confirmed":False},{"confirmed":"true"},{"service":"radarr"},{"fileId":0},{"seriesId":True},{"fileId":"7"}):
            with self.subTest(invalid=invalid),patch("server.arr") as arr:
                with self.assertRaises(ValueError):server.action({**self.request,**invalid})
                arr.assert_not_called()

    def test_stale_or_missing_file_never_deleted(self):
        for changed in ({"episodeFileId":8},{"seriesId":10},{"hasFile":False},{"id":22}):
            with self.subTest(changed=changed),patch("server.arr",return_value={**self.episode,**changed}) as arr:
                with self.assertRaises(ValueError):server.action(self.request)
                arr.assert_called_once_with("sonarr","episode/21")

    def test_shared_or_changed_file_never_deleted(self):
        for linked in ([],[self.episode,{**self.episode,"id":22}],[{**self.episode,"id":22}]):
            with self.subTest(linked=linked),patch("server.arr",side_effect=[self.episode,linked]) as arr:
                with self.assertRaises(ValueError):server.action(self.request)
                self.assertEqual(arr.call_count,2)

if __name__=="__main__":unittest.main()
