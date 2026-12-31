import json
import pathlib
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "backend"))
import discover
from streaming_providers import tmdb_row

class RatingTests(unittest.TestCase):
    def test_migration_preserves_rows_and_only_resets_once(self):
        with tempfile.TemporaryDirectory() as state:
            with discover.db(state) as c:
                c.execute("delete from meta where k='rating-index-v1'")
                c.execute("insert into shows values(1,'Legacy','N','2025-01-01',10,?)",
                          (json.dumps({"id":1,"title":"Legacy","language":"English"}),))
                discover.putmeta(c,"page",388)
                discover.putmeta(c,"done",123456)
            with discover.db(state) as c:
                self.assertEqual(discover.getmeta(c,"page",""),"0")
                self.assertEqual(discover.getmeta(c,"done",""),"0")
                self.assertEqual(c.execute("select count(*) from shows").fetchone()[0],1)
                discover.putmeta(c,"page",12)
                discover._status_table(c)
                c.execute("insert into title_preview values('tv',1,0,?)",(json.dumps({"rating":7.8}),))
                self.assertEqual(discover.cached_tv_ratings(c,[{"id":1}])[0]["rating"],7.8)
                discover.insert(c,[{"id":1,"name":"Legacy","language":"English","rating":{"average":8.2}}])
                self.assertEqual(discover.cached_tv_ratings(c,[{"id":1}])[0]["rating"],8.2)
            with discover.db(state) as c:
                self.assertEqual(discover.getmeta(c,"page",""),"12")
                self.assertEqual(discover.cached_tv_ratings(c,[{"id":1,"rating":None}])[0]["rating"],None)

    def test_source_rating(self):
        self.assertEqual(discover.normalize({"id":1,"name":"Test","rating":{"average":7.4}})["rating"],7.4)
        self.assertIsNone(discover.normalize({"id":1,"name":"Test"})["rating"])
        row={"id":1,"name":"Test","original_language":"en","vote_average":8.1,"vote_count":4}
        self.assertEqual(tmdb_row(row,"tv")["rating"],8.1)
        self.assertIsNone(tmdb_row({**row,"vote_count":0},"tv")["rating"])
