from unittest import TestCase

from abstractions import Card, Event, JoinEvent, Suit
from core import Order, Player
from core.ai import AIContext, AaronAI, MasterAI, RookieAI, create_ai
from core.trick import Trick
from core.updates import GamePhase
from services.match import MatchService
from services.store import MatchStore


class AaronAITests(TestCase):
    def _run_full_ai_game(self, difficulty: str) -> None:
        service = MatchService(store=MatchStore(":memory:"))
        match_id = service.create(
            {"seats": 4, "autoDeal": True, "aiDifficulty": difficulty}
        ).json()["id"]

        for i in range(4):
            service.add_ai(Event("", {"matchId": match_id}), name=f"AaronAI {i + 1}")

        ended = False
        for _ in range(250):
            rooms = service.step_ai_all()
            if not rooms:
                break
            for room in rooms:
                for update in room:
                    if update.name == "end":
                        ended = True
            if ended:
                break

        self.assertTrue(
            ended,
            f"4 {difficulty} AI bots should cleanly complete a full Sheng Ji game",
        )

    def test_full_game_played_end_to_end_by_all_three_ai_difficulties(self) -> None:
        for difficulty in ("easy", "medium", "hard"):
            self._run_full_ai_game(difficulty)

    def test_create_ai_factory_returns_distinct_tiers(self) -> None:
        self.assertIsInstance(create_ai("easy"), RookieAI)
        self.assertIsInstance(create_ai("medium"), AaronAI)
        self.assertIsInstance(create_ai("hard"), MasterAI)
        self.assertIsInstance(create_ai("unknown"), AaronAI)

    def test_master_ai_feeds_points_to_winning_teammate(self) -> None:
        order = Order(2)
        order.reset(Suit.SPADE)
        ai = MasterAI()

        # Teammate pid=2 leads Ace of Hearts and is winning; pid=0 is last to play
        trick = Trick(4, order)
        p2 = Player(2, "Mate", "", is_ai=True)
        p3 = Player(3, "Opp1", "", is_ai=True)
        p1 = Player(1, "Opp2", "", is_ai=True)
        c2, c3, c1 = Card(100, Suit.HEART, 1), Card(101, Suit.HEART, 3), Card(102, Suit.HEART, 4)
        p2.draw([c2])
        p3.draw([c3])
        p1.draw([c1])
        trick.play(p2, [c2])
        trick.play(p3, [c3])
        trick.play(p1, [c1])

        me = Player(0, "Bot", "", is_ai=True)
        me.draw(
            [
                Card(1, Suit.HEART, 6),
                Card(2, Suit.HEART, 10),  # 10 points!
                Card(3, Suit.HEART, 7),
            ]
        )
        ctx = AIContext(defenders={0, 2}, tricks=[], player_count=4)
        chosen = ai.choose_play(me, order, trick, [Card(1, Suit.HEART, 6)], context=ctx)
        self.assertEqual([2], [c.id for c in chosen])

    def test_master_ai_ruffs_point_trick_when_void_and_opponent_winning(self) -> None:
        order = Order(2)
        order.reset(Suit.SPADE)
        ai = MasterAI()

        # Opponent pid=1 leads King of Hearts (10 points)
        trick = Trick(4, order)
        p1 = Player(1, "Opp", "", is_ai=True)
        c1 = Card(100, Suit.HEART, 13)
        p1.draw([c1])
        trick.play(p1, [c1])
        me = Player(0, "Bot", "", is_ai=True)
        me.draw(
            [
                Card(1, Suit.CLUB, 4),
                Card(2, Suit.SPADE, 6),  # low trump
                Card(3, Suit.SPADE, 1),  # high trump
            ]
        )
        ctx = AIContext(defenders={0, 2}, tricks=[], player_count=4)
        chosen = ai.choose_play(me, order, trick, [Card(1, Suit.CLUB, 4)], context=ctx)
        self.assertEqual([2], [c.id for c in chosen])

    def test_master_ai_creates_void_and_protects_points_in_kitty(self) -> None:
        order = Order(2)
        order.reset(Suit.SPADE)
        ai = MasterAI()
        hand = [
            Card(1, Suit.SPADE, 2),  # trump
            Card(2, Suit.HEART, 10),  # 10 points
            Card(3, Suit.DIAMOND, 4),  # singleton off-suit 0-pt
            Card(4, Suit.CLUB, 3),  # off-suit 0-pt
            Card(5, Suit.CLUB, 6),
            Card(6, Suit.CLUB, 7),
            Card(7, Suit.HEART, 1),  # Ace
        ]
        buried = ai.choose_kitty(hand, order, 2)
        buried_ids = {c.id for c in buried}
        self.assertIn(3, buried_ids)
        self.assertNotIn(1, buried_ids)
        self.assertNotIn(2, buried_ids)
        self.assertNotIn(7, buried_ids)

    def test_solo_human_with_three_ai_bots_via_settings(self) -> None:
        service = MatchService(store=MatchStore(":memory:"))
        match_id = service.create(
            {"seats": 4, "autoDeal": True, "aiCount": 3, "aiDifficulty": "hard"}
        ).json()["id"]
        room = service.join(
            JoinEvent("human_sid", {"matchId": match_id, "playerName": "Aaron"})
        )
        updates = list(room)
        match_resp = service.get(match_id)
        self.assertIsNotNone(match_resp)
        assert match_resp is not None
        resp_json = match_resp.json()
        self.assertEqual("hard", resp_json["settings"]["aiDifficulty"])
        players = resp_json["players"]
        self.assertEqual(4, len(players))
        self.assertEqual(3, sum(1 for p in players if p["isAi"]))
        self.assertTrue(any(u.name == "start" for u in updates))
        service.step_ai_all()
        self.assertEqual(
            GamePhase.DRAW,
            service._MatchService__matches[match_id]._Match__games[-1].phase,
        )
