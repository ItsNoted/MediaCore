import datetime as dt
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
import discover
from streaming_providers import discover_provider


class RecentPopularTests(unittest.TestCase):
    def test_tv_recent_popular_filters_before_pagination_and_preserves_other_sorts(self):
        today = dt.date.today()
        def item(i, title, age, weight, image=True):
            return {"id": i, "name": title, "premiered": (today - dt.timedelta(days=age)).isoformat(),
                    "weight": weight, "language": "English",
                    "image": {"medium": f"https://example.invalid/{i}.jpg"} if image else None}
        with tempfile.TemporaryDirectory() as state:
            with discover.db(state) as c:
                discover.insert(c, [item(1,"Old classic",1000,100),
                    item(2,"Newer popular",10,100),item(3,"Older popular",30,100),
                    item(4,"Fresh unpopular",2,10),item(5,"No poster",1,100,False),
                    item(6,"Future",-1,100), item(7,"Newer popular",10,100)])
            with patch.object(discover,"start"):
                q = {"kind":["tv"],"sort":["recent_popular"]}
                d = discover.discover(state,q)
                self.assertEqual([x["id"] for x in d["rows"]],[2,7,3,4])
                self.assertEqual(d["total"],4)
                self.assertEqual(discover.discover(state,{**q,"page":["2"]})["rows"],[])
                self.assertEqual(discover.discover(state,{**q,"q":["No poster"]})["rows"][0]["id"],5)
                self.assertEqual(discover.discover(state,{**q,"mode":["upcoming"]})["rows"][0]["id"],6)
                self.assertIn(1,[x["id"] for x in discover.discover(state,{**q,"sort":["default"]})["rows"]])

    def test_provider_uses_popularity_recent_dates_and_artwork(self):
        today=dt.date.today()
        def mock_call(key,path,params):
            self.assertEqual(path,"/discover/tv")
            self.assertEqual(params["sort_by"],"popularity.desc")
            self.assertEqual(params["first_air_date.gte"],(today-dt.timedelta(days=730)).isoformat())
            self.assertEqual(params["first_air_date.lte"],today.isoformat())
            return {"total_pages":1,"results":[
                {"id":1,"name":"With artwork","original_language":"en","poster_path":"/a.jpg"},
                {"id":2,"name":"Without artwork","original_language":"en"}]}
        d=discover_provider("fake",mock_call,"tv","netflix","popular","",1,"recent_popular")
        self.assertEqual([r["id"] for r in d["rows"]],[1])
