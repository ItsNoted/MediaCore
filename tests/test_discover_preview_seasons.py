import json
import tempfile
import time
import unittest
from unittest.mock import Mock, patch
import discover

class PreviewSeasonsTests(unittest.TestCase):
    def test_tvmaze_embeds_seasons_once_and_excludes_specials(self):
        with tempfile.TemporaryDirectory() as state:
            with discover.db(state) as c:
                c.execute("create table if not exists title_preview(kind text,id integer,checked real,data text,primary key(kind,id))")
                c.execute("insert into title_preview values(?,?,?,?)", ("tv", 123, time.time(), json.dumps({"language":"English","cast":[]})))
            response = Mock(ok=True)
            response.json.return_value = {"id":123,"name":"Example","language":"English","status":"Running","_embedded":{"cast":[],"seasons":[{"number":0},{"number":1},{"number":2},{"number":2}]}}
            with patch.object(discover.requests,"get",return_value=response) as get:
                result = discover.preview(state,"tv",123)
                self.assertEqual(result["seasonCount"],2)
                self.assertEqual(get.call_args.kwargs["params"],{"embed[]":["cast","seasons"]})
                self.assertEqual(discover.preview(state,"tv",123)["seasonCount"],2)
                self.assertEqual(get.call_count,1)

    def test_tmdb_uses_reported_number_not_specials(self):
        with tempfile.TemporaryDirectory() as state:
            discover.keypath(state).write_text("fixture-key")
            data = {"name":"Example","original_language":"en","number_of_seasons":4,"status":"Ended","seasons":[{"season_number":0}],"credits":{"cast":[]}}
            with patch.object(discover,"tmdb_call",return_value=data) as req:
                self.assertEqual(discover.preview(state,"tmdb-tv",234)["seasonCount"],4)
                self.assertEqual(req.call_count,1)

    def test_missing_seasons_remains_unknown_not_zero(self):
        with tempfile.TemporaryDirectory() as state:
            response=Mock(ok=True)
            response.json.return_value={"id":123,"name":"Example","language":"English","_embedded":{"cast":[]}}
            with patch.object(discover.requests,"get",return_value=response):
                self.assertIsNone(discover.preview(state,"tv",123)["seasonCount"])

if __name__ == "__main__":
    unittest.main()
