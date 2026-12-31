import os
import tempfile
from unittest import TestCase

from abstractions import JoinEvent
from core.updates import MatchPhase
from services.match import MatchService
from services.store import MatchStore


class MatchStoreTests(TestCase):
    def test_persist_and_restore_match_across_restarts(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            db_path = os.path.join(tmpdir, "test.db")
            store1 = MatchStore(db_path)
            service1 = MatchService(store=store1)

            resp = service1.create({"seats": 4, "autoDeal": True, "logs": True})
            match_id = resp.json()["id"]
            for i in range(4):
                service1.join(
                    JoinEvent(f"sid{i}", {"matchId": match_id, "playerName": f"P{i}"})
                )
            store1.close()

            # Simulate server restart with a fresh MatchService reading same SQLite DB
            store2 = MatchStore(db_path)
            service2 = MatchService(store=store2)
            restored = service2.get(match_id)
            self.assertIsNotNone(restored)
            assert restored is not None
            data = restored.json()
            self.assertEqual(match_id, data["id"])
            self.assertEqual(4, len(data["players"]))
            self.assertEqual(["P0", "P1", "P2", "P3"], [p["name"] for p in data["players"]])
            matches = service2.list_matches()
            self.assertEqual(1, len(matches))
            self.assertEqual(int(MatchPhase.STARTED), matches[0]["phase"])

            # Next created match gets a new monotonically increasing ID
            resp2 = service2.create({"seats": 4})
            self.assertEqual(match_id + 1, resp2.json()["id"])
            store2.close()
