from unittest import TestCase

from abstractions import JoinEvent, PlayerEvent
from core.updates import MatchPhase
from services.match import MatchService
from services.store import MatchStore


class PauseResumeTests(TestCase):
    def _create_started_match(self) -> tuple[MatchService, int]:
        service = MatchService(store=MatchStore(":memory:"))
        match_id = service.create({"seats": 4, "autoDeal": True}).json()["id"]
        for i in range(4):
            service.join(
                JoinEvent(f"sid{i}", {"matchId": match_id, "playerName": f"P{i}"})
            )
        return service, match_id

    def test_manual_pause_and_resume_blocks_actions_while_paused(self) -> None:
        service, match_id = self._create_started_match()
        room = service.pause(PlayerEvent("sid0", {"matchId": match_id, "playerId": 0}))
        self.assertIsNotNone(room)
        updates = list(room)
        self.assertTrue(any(u.name == "match" and u.json()["phase"] == MatchPhase.PAUSED for u in updates))

        # Action while paused returns PlayerError
        err_room = service.draw(PlayerEvent("sid0", {"matchId": match_id, "playerId": 0}))
        self.assertTrue(any(u.name == "error" for u in err_room))

        # Resume allows actions again
        res_room = service.resume(PlayerEvent("sid0", {"matchId": match_id, "playerId": 0}))
        self.assertTrue(any(u.name == "match" and u.json()["phase"] == MatchPhase.STARTED for u in res_room))

    def test_disconnect_pauses_and_rejoin_sends_full_sync_and_resumes(self) -> None:
        service, match_id = self._create_started_match()
        rooms = service.disconnect("sid2")
        self.assertEqual(1, len(rooms))
        self.assertTrue(
            any(u.name == "match" and u.json()["phase"] == MatchPhase.PAUSED for u in rooms[0])
        )

        # Rejoin as P2 with a new socket ID
        rejoin_room = service.join(
            JoinEvent("sid2_new", {"matchId": match_id, "playerName": "P2"})
        )
        updates = list(rejoin_room)
        sync = next((u for u in updates if u.name == "sync"), None)
        self.assertIsNotNone(sync)
        assert sync is not None
        payload = sync.json()
        self.assertEqual(2, payload["viewerPid"])
        self.assertEqual(int(MatchPhase.STARTED), payload["matchPhase"])
        self.assertEqual(4, len(payload["players"]))
        # Viewer sees their own real cards, opponents' cards are masked
        p2 = next(p for p in payload["players"] if p["pid"] == 2)
        p0 = next(p for p in payload["players"] if p["pid"] == 0)
        self.assertTrue(all(c["suit"] != "U" for c in p2["hand"]))
        self.assertTrue(all(c["suit"] == "U" for c in p0["hand"]))
