import unittest
from unittest.mock import Mock
import manual_imports as m


def queue(id, download, series=22, episode=100, **kw):
    return {"id": id, "title": "Fixture", "downloadId": download, "status": "completed",
            "trackedDownloadState": "importBlocked", "trackedDownloadStatus": "warning",
            "sizeleft": 0, "seriesId": series, "episodeId": episode,
            "episodeHasFile": False, **kw}


def candidate(download, series=22, episode=100, **kw):
    return {"path": "/fixture/" + download + ".mkv", "name": "Fixture.mkv", "downloadId": download,
            "series": {"id": series}, "episodes":[{"id":episode,"hasFile":False,"seasonNumber":1,"episodeNumber":2}],
            "rejections": [], "quality":{"quality":{"id":3}}, "languages":[{"id":1}],
            "releaseType":"singleEpisode", "indexerFlags":0, **kw}


class ImportTests(unittest.TestCase):
    def setUp(self):
        m.IN_FLIGHT.clear()
        self.rows={"sonarr":[queue(1,"ready"),queue(2,"wrong",episode=101),
                               queue(3,"existing",episode=102,episodeHasFile=True),
                               queue(4,"active",episode=103,status="downloading")],
                   "radarr":[queue(9,"movie",movieId=33)]}
        self.files={"ready":[candidate("ready")],"wrong":[candidate("wrong",episode=999)],
                    "existing":[candidate("existing",episode=102)],
                    "movie":[{**candidate("movie"),"movie":{"id":33,"hasFile":False}}]}
        def arr(service, path, **kwargs):
            if path=="queue":return {"records":self.rows[service],"totalRecords":len(self.rows[service])}
            if path=="manualimport":return self.files.get(kwargs["params"]["downloadId"],[])
            if path=="queue/bulk":
                ids=kwargs["body"]["ids"]
                downloads={r["downloadId"] for r in self.rows[service] if r["id"] in ids}
                self.rows[service]=[r for r in self.rows[service] if r["downloadId"] not in downloads]
                return {}
            if path=="command":return {"id":123 if service=="sonarr" else 456}
            if path.startswith("command/"):return {"status":"started"}
            raise AssertionError(path)
        self.arr=Mock(side_effect=arr)

    def test_list_preview_and_explicit_submit(self):
        groups=m.listing(self.arr)["groups"]
        self.assertEqual(len(groups),4)
        self.assertNotIn("_download",groups[0])
        review=m.preview(self.arr,{})
        self.assertEqual((review["ready"],review["fileCount"]),(2,2))
        self.assertFalse(any(call.kwargs.get("method")=="POST" for call in self.arr.call_args_list))
        with self.assertRaises(ValueError):m.submit(self.arr,{"digest":review["digest"]})
        with self.assertRaises(ValueError):m.submit(self.arr,{"confirmed":True,"digest":"wrong"})
        self.assertFalse(any(call.kwargs.get("method")=="POST" for call in self.arr.call_args_list))
        result=m.submit(self.arr,{"confirmed":True,"digest":review["digest"]})
        self.assertEqual(len(result["submitted"]),2)
        posts=[call for call in self.arr.call_args_list if call.kwargs.get("method")=="POST"]
        self.assertEqual(len(posts),2)
        self.assertEqual(posts[0].kwargs["body"]["files"][0]["episodeIds"],[100])
        self.assertEqual(posts[1].kwargs["body"]["files"][0]["movieId"],33)
        self.assertEqual(posts[0].kwargs["body"]["name"],"ManualImport")
        self.assertEqual(posts[0].kwargs["body"]["files"][0]["downloadId"],"ready")
        self.assertEqual(m.preview(self.arr,{})["ready"],0)

    def test_rejected_and_duplicate_candidates_never_import(self):
        self.files["ready"][0]["rejections"]=[{"reason":"Unknown series"}]
        self.assertEqual(m.preview(self.arr,{"selection":{"service":"sonarr","id":1}})["ready"],0)
        self.files["ready"]=[candidate("ready"),{**candidate("ready"),"path":"/fixture/duplicate.mkv"}]
        self.assertEqual(m.preview(self.arr,{"selection":{"service":"sonarr","id":1}})["ready"],0)
        self.files["ready"]=[candidate("ready")]
        self.rows["sonarr"].append(queue(5,"another"))
        self.files["another"]=[candidate("another")]
        self.assertEqual(m.preview(self.arr,{})["ready"],1)

    def test_digest_changes_when_queue_changes(self):
        r=m.preview(self.arr,{})
        self.rows["radarr"].clear()
        with self.assertRaises(ValueError):m.submit(self.arr,{"confirmed":True,"digest":r["digest"]})
        self.assertFalse(any(call.kwargs.get("method")=="POST" for call in self.arr.call_args_list))


    def test_clear_only_confirmed_completed_waiting_groups(self):
        self.rows["sonarr"].append(queue(8,"wrong",episode=104))
        snapshot=m.listing(self.arr)
        self.assertEqual((snapshot["clearCount"],snapshot["clearEntries"]),(4,5))
        with self.assertRaises(ValueError):m.clear(self.arr,{"digest":snapshot["clearDigest"],"blocklist":True})
        with self.assertRaises(ValueError):m.clear(self.arr,{"confirmed":True,"digest":"wrong","blocklist":True})
        self.assertFalse(any(c.kwargs.get("method")=="DELETE" for c in self.arr.call_args_list))
        result=m.clear(self.arr,{"confirmed":True,"digest":snapshot["clearDigest"],"blocklist":True})
        self.assertEqual((result["cleared"],result["clearedEntries"],result["unverified"]),(4,5,0))
        deletes=[c for c in self.arr.call_args_list if c.kwargs.get("method")=="DELETE"]
        self.assertEqual(len(deletes),2)
        self.assertEqual(deletes[0].kwargs["body"],{"ids":[1,2,3]})
        self.assertEqual(deletes[1].kwargs["body"],{"ids":[9]})
        for call in deletes:
            self.assertEqual(call.kwargs["params"],{"removeFromClient":"false","blocklist":"true","skipRedownload":"true","changeCategory":"false"})
        self.assertEqual([r["id"] for r in self.rows["sonarr"]],[4])

    def test_clear_refuses_changed_queue_and_ignores_inflight(self):
        m.IN_FLIGHT[("sonarr","ready")]=123
        snapshot=m.listing(self.arr)
        self.assertEqual(snapshot["clearCount"],3)
        self.rows["radarr"].clear()
        with self.assertRaises(ValueError):m.clear(self.arr,{"confirmed":True,"digest":snapshot["clearDigest"],"blocklist":False})
        self.assertFalse(any(c.kwargs.get("method")=="DELETE" for c in self.arr.call_args_list))
        snapshot=m.listing(self.arr)
        result=m.clear(self.arr,{"confirmed":True,"digest":snapshot["clearDigest"],"blocklist":False})
        self.assertEqual(result["cleared"],2)
        delete=next(c for c in self.arr.call_args_list if c.kwargs.get("method")=="DELETE")
        self.assertEqual(delete.kwargs["params"]["blocklist"],"false")
        self.assertEqual([r["id"] for r in self.rows["sonarr"]],[1,4])
