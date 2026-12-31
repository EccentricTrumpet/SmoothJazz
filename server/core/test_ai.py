from unittest import TestCase

from abstractions import Event, JoinEvent
from core.updates import GamePhase
from services.match import MatchService
from services.store import MatchStore


class AaronAITests(TestCase):
    def test_full_game_played_end_to_end_by_four_aaron_ai_bots(self) -> None:
        service = MatchService(store=MatchStore(":memory:"))
        match_id = service.create({"seats": 4, "autoDeal": True}).json()["id"]

        # Add 4 AI players to start the match
        for i in range(4):
            service.add_ai(Event("", {"matchId": match_id}), name=f"AaronAI {i + 1}")

        # Step AI until the entire 25-trick game finishes (<= 200 steps)
        ended = False
        for _ in range(200):
            rooms = service.step_ai_all()
            if not rooms:
                break
            for room in rooms:
                for update in room:
                    if update.name == "end":
                        ended = True
            if ended:
                break

        self.assertTrue(ended, "4 AaronAI bots should cleanly complete a full Sheng Ji game")

    def test_solo_human_with_three_ai_bots_via_settings(self) -> None:
        service = MatchService(store=MatchStore(":memory:"))
        match_id = service.create(
            {"seats": 4, "autoDeal": True, "aiCount": 3}
        ).json()["id"]
        room = service.join(
            JoinEvent("human_sid", {"matchId": match_id, "playerName": "Aaron"})
        )
        updates = list(room)
        match_resp = service.get(match_id)
        self.assertIsNotNone(match_resp)
        assert match_resp is not None
        players = match_resp.json()["players"]
        self.assertEqual(4, len(players))
        self.assertEqual(3, sum(1 for p in players if p["isAi"]))
        self.assertTrue(any(u.name == "start" for u in updates))
        # AI can immediately bid or step without crashing
        service.step_ai_all()
        self.assertEqual(GamePhase.DRAW, service._MatchService__matches[match_id]._Match__games[-1].phase)
