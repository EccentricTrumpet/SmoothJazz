import time
from unittest import TestCase

from abstractions import JoinEvent
from core.updates import GamePhase
from services.match import MatchService
from services.store import MatchStore


class ActionTimerTests(TestCase):
    def test_timeout_auto_draws_hides_kitty_and_plays_legally(self) -> None:
        service = MatchService(store=MatchStore(":memory:"))
        match_id = service.create(
            {"seats": 4, "autoDeal": True, "turnTimeout": 15}
        ).json()["id"]
        for i in range(4):
            service.join(
                JoinEvent(f"sid{i}", {"matchId": match_id, "playerName": f"P{i}"})
            )

        # Before deadline: no timeout action
        self.assertEqual([], service.tick_timers(now=time.time()))

        # Expire timer during DRAW (kitty pickup) -> auto draws kitty -> KITTY phase
        rooms = service.tick_timers(now=time.time() + 100)
        self.assertEqual(1, len(rooms))
        self.assertTrue(
            any(u.name == "draw" and u.json().get("phase") == GamePhase.KITTY for u in rooms[0])
        )

        # Expire timer during KITTY -> auto hides 8 lowest cards -> PLAY phase
        rooms = service.tick_timers(now=time.time() + 200)
        self.assertEqual(1, len(rooms))
        self.assertTrue(
            any(u.name == "kitty" and u.json().get("phase") == GamePhase.PLAY for u in rooms[0])
        )

        # Expire timer during PLAY for all 4 players -> completes full legal trick!
        for step in range(4):
            rooms = service.tick_timers(now=time.time() + 300 + step * 100)
            self.assertEqual(1, len(rooms))
            self.assertTrue(any(u.name == "play" for u in rooms[0]))
