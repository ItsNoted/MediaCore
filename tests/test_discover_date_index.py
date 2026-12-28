import tempfile
import unittest
import discover


class DiscoverDateIndexTests(unittest.TestCase):
    def test_existing_database_gains_date_indexes_without_reset(self):
        with tempfile.TemporaryDirectory() as state:
            c = discover.db(state)
            discover.insert(
                c,
                [
                    {
                        "id": 1,
                        "name": "One",
                        "language": "English",
                        "premiered": "2001-01-01",
                    },
                    {
                        "id": 2,
                        "name": "Two",
                        "language": "English",
                        "premiered": "2025-01-01",
                    },
                    {"id": 3, "name": "Unknown", "language": "English"},
                    {
                        "id": 4,
                        "name": "Foreign",
                        "language": "French",
                        "premiered": "2026-01-01",
                    },
                ],
            )
            discover.putmeta(c, "done", 1)
            c.execute("drop index discover_english_newest")
            c.execute("drop index discover_english_oldest")
            c.execute("delete from meta where k='date-sort-index-v1'")
            c.commit()
            c.close()
            c = discover.db(state)
            self.assertEqual(discover.getmeta(c, "done", 0), "1")
            self.assertEqual(c.execute("select count(*) from shows").fetchone()[0], 4)
            for name, direction, expected in [
                ("newest", "desc", [2, 1, 3]),
                ("oldest", "asc", [1, 2, 3]),
            ]:
                query = (
                    "select id from shows where "
                    + discover._ENGLISH_SQL
                    + f" order by (premiered is null or premiered='') asc, premiered {direction}, weight desc, title asc limit 36"
                )
                self.assertEqual([r[0] for r in c.execute(query)], expected)
                self.assertIn(
                    "discover_english_" + name,
                    str(c.execute("explain query plan " + query).fetchall()),
                )
            c.close()
