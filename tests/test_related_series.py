import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import related_series

def row(ident, **kw):
    return dict(id=ident,name="Show "+str(ident),original_language="en",
         first_air_date="2023-01-01",poster_path="/x.jpg",vote_count=10,vote_average=7.8,**kw)

class RelatedTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.state=Path(self.temp.name)
        (self.state/"discover-tmdb.key").write_text("fake-key")
    def tearDown(self):
        self.temp.cleanup()
    def test_recommendations_dedupe_language_and_fallback(self):
        foreign=row(4); foreign["original_language"]="fr"
        no_poster=row(5); no_poster["poster_path"]=None
        with patch("related_series.discover.tmdb_call",side_effect=[
            {"tv_results":[{"id":1}]},
            {"results":[row(1),row(2),row(2),foreign,no_poster,row(6,adult=True)]},
            {"results":[row(2),row(3)]}
        ]) as call:
            result=related_series.lookup(self.state,"tvdb",366668)
            self.assertEqual([x["id"] for x in result["rows"]],[2,3])
            self.assertEqual(result["rows"][0]["rating"],7.8)
            self.assertEqual(result["rows"][0]["sourceKind"],"tmdb-tv")
            self.assertEqual(call.call_count,3)
            self.assertEqual(related_series.lookup(self.state,"tvdb",366668),result)
            self.assertEqual(related_series.lookup(self.state,"tmdb",1),result)
            self.assertEqual(call.call_count,3)
    def test_missing_key_and_invalid_id(self):
        (self.state/"discover-tmdb.key").unlink()
        with patch("related_series.discover.tmdb_call") as call:
            self.assertEqual(related_series.lookup(self.state,"tmdb",1),{"configured":False,"rows":[]})
            call.assert_not_called()
        with self.assertRaises(ValueError): related_series.lookup(self.state,"tvmaze",0)
    def test_temporary_failure_and_retry_backoff(self):
        with patch("related_series.discover.tmdb_call",side_effect=ValueError("secret")) as call:
            result=related_series.lookup(self.state,"tmdb",1)
            self.assertTrue(result["unavailable"])
            self.assertNotIn("secret",str(result))
            self.assertEqual(related_series.lookup(self.state,"tmdb",1),result)
            call.assert_called_once()
    def test_exact_mapping_ambiguity(self):
        with patch("related_series.discover.tmdb_call",return_value={"tv_results":[{"id":1},{"id":2}]}) as call:
            self.assertEqual(related_series.lookup(self.state,"tvdb",9)["rows"],[])
            call.assert_called_once()
