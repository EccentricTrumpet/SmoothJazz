from unittest import TestCase

from abstractions import CallPartnerEvent, CardsEvent, Event, Room, Suit
from core import KITTY_SIZE, Order, Player, game_config_for_players
from core.format import Format
from core.game import Game
from core.players import Players
from core.trick import Trick
from core.updates import GamePhase
from testing import JB, JR, initialize
from testing.spades import S2, S5


class GameTests(TestCase):
    def test_end_players_level_up(self) -> None:
        cases = [
            # Attackers + 4
            (([6, 6, 6, 6], 275), ([6, 10, 6, 10], 1)),
            (([6, 6, 6, 6], 240), ([6, 10, 6, 10], 1)),
            # Attackers + 3
            (([6, 6, 6, 6], 235), ([6, 9, 6, 9], 1)),
            (([6, 6, 6, 6], 200), ([6, 9, 6, 9], 1)),
            # Attackers + 2
            (([6, 6, 6, 6], 195), ([6, 8, 6, 8], 1)),
            (([6, 6, 6, 6], 160), ([6, 8, 6, 8], 1)),
            # Attackers + 1
            (([6, 6, 6, 6], 155), ([6, 7, 6, 7], 1)),
            (([6, 6, 6, 6], 120), ([6, 7, 6, 7], 1)),
            # Attackers
            (([6, 6, 6, 6], 115), ([6, 6, 6, 6], 1)),
            (([6, 6, 6, 6], 80), ([6, 6, 6, 6], 1)),
            # Defenders + 1
            (([5, 5, 5, 5], 75), ([6, 5, 6, 5], 2)),
            (([5, 5, 5, 5], 40), ([6, 5, 6, 5], 2)),
            # Defenders + 2
            (([5, 5, 5, 5], 35), ([7, 5, 7, 5], 2)),
            (([5, 5, 5, 5], 5), ([7, 5, 7, 5], 2)),
            # Defenders + 3
            (([5, 5, 5, 5], 0), ([8, 5, 8, 5], 2)),
            (([5, 5, 5, 5], -35), ([8, 5, 8, 5], 2)),
            # Defenders + 4
            (([5, 5, 5, 5], -40), ([9, 5, 9, 5], 2)),
            (([5, 5, 5, 5], -75), ([9, 5, 9, 5], 2)),
            # Defenders + 5
            (([5, 5, 5, 5], -80), ([10, 5, 10, 5], 2)),
            (([5, 5, 5, 5], -115), ([10, 5, 10, 5], 2)),
            # Boss levels
            (([2, 2, 2, 2], 120), ([2, 2, 2, 2], 1)),
            (([6, 6, 6, 6], 280), ([6, 10, 6, 10], 1)),
            (([5, 5, 5, 5], -120), ([10, 5, 10, 5], 2)),
        ]
        for setup, expected in cases:
            with self.subTest(setup=setup, expected=expected):
                (start_levels, score) = setup
                (next_levels, next_lead) = expected

                players = Players()
                for level in start_levels:
                    players.add("", "").level = level
                game = Game(players, Room(Event("", {"matchId": 0})), 0)
                game._tricks.append(Trick(4, Order(2)))

                # Set protected fields
                game._score = score
                game._end()

                self.assertEqual(next_lead, game.next_pid)
                for index, level in enumerate(next_levels):
                    self.assertEqual(level, players[index].level)

    def test_end_adds_kitty_score(self) -> None:
        cases = [
            # Defender
            (([JR, JR, JR, JR, JR, JR, JR, JR, S5], [JR], 0), 0),
            # Single
            (([JR, JR, JR, JR, JR, JR, JR, JR, S5], [JR], 1), 10),
            # Pair
            (([JR, JR, JR, JR, JR, JR, JR, JR, S5], [JR, JR], 1), 20),
            # Tractors
            (([JR, JR, JR, JR, JR, JR, JR, JR, S5], [JR, JR, JB, JB], 1), 40),
            (([JR, JR, JR, JR, JR, JR, JR, JR, S5], [JR, JR, JB, JB, S2, S2], 1), 80),
        ]
        for setup, expected in cases:
            with self.subTest(setup=setup, expected=expected):
                (raw_kitty, raw_play, player) = setup
                kitty = initialize(raw_kitty)
                play = initialize(raw_play)

                order = Order(2)
                players = Players([Player(i, "", "") for i in range(2)])
                game = Game(players, Room(Event("", {"matchId": 0})), 0)
                trick = Trick(2, order)
                trick.winner_pid = player
                trick._plays[player] = Format(order, play)
                game._tricks.append(trick)

                # Set protected fields
                game._kitty = kitty
                game._end()

                self.assertEqual(expected, game._score)

    def test_match_options_auto_deal(self) -> None:
        players = Players([Player(i, f"P{i}", f"sid{i}") for i in range(4)])
        room = Room(Event("sid0", {"matchId": 0}))
        game = Game(players, room, 0, options={"autoDeal": True})
        self.assertEqual(KITTY_SIZE, len(game._deck))
        for i in range(4):
            self.assertEqual(25, len(players[i]._hand))
        self.assertEqual(GamePhase.DRAW, game.phase)

    def test_match_options_linear_kitty_multiplier(self) -> None:
        kitty = initialize([JR, JR, JR, JR, JR, JR, JR, S5])
        play = initialize([JR, JR, JB, JB])  # 2-pair tractor
        order = Order(2)
        players = Players([Player(i, "", "") for i in range(2)])
        game = Game(
            players,
            Room(Event("", {"matchId": 0})),
            0,
            options={"kittyMultiplier": "linear"},
        )
        trick = Trick(2, order)
        trick.winner_pid = 1
        trick._plays[1] = Format(order, play)
        game._tricks.append(trick)
        game._kitty = kitty
        game._end()
        # Linear: 2 * (1 + 2) = 6x * 5 points = 30
        self.assertEqual(30, game._score)

    def test_match_options_no_trump_crossing_disabled(self) -> None:
        players = Players([Player(i, "", "") for i in range(4)])
        for i in range(4):
            players[i].level = 5  # Boss level
        game = Game(
            players,
            Room(Event("", {"matchId": 0})),
            0,
            options={"noTrumpCrossing": False},
        )
        game._tricks.append(Trick(4, Order(5)))
        game._score = 0
        game._end()
        # Defenders stay at boss level 5 because no-trump crossing is disabled
        self.assertEqual(5, players[0].level)
        self.assertEqual(5, players[2].level)

    def test_match_options_chao_di(self) -> None:
        players = Players([Player(i, f"P{i}", f"sid{i}") for i in range(4)])
        room = Room(Event("sid0", {"matchId": 0}))
        game = Game(players, room, 0, options={"chaoDi": True})
        # Simulate hidden kitty and PLAY phase with 0 tricks
        game._kitty = initialize([S5] * KITTY_SIZE)
        game.phase = GamePhase.PLAY
        bid_cards = initialize([JR, JR])
        players[1]._hand = list(bid_cards)
        ev = CardsEvent(
            "sid1",
            {
                "matchId": 0,
                "playerId": 1,
                "cards": [c.json() for c in bid_cards],
            },
        )
        game.bid(ev, room)
        self.assertEqual(GamePhase.KITTY, game.phase)
        self.assertEqual(1, game._active_pid)
        self.assertEqual(0, len(game._kitty))
        self.assertEqual(KITTY_SIZE + 2, len(players[1]._hand))

    def test_match_options_custom_points_threshold_and_min_points(self) -> None:
        players = Players([Player(i, "", "") for i in range(4)])
        for i in range(4):
            players[i].level = 6
        game = Game(
            players,
            Room(Event("", {"matchId": 0})),
            0,
            options={"pointsThreshold": 15, "minPoints": 15},
        )
        game._tricks.append(Trick(4, Order(6)))
        # With threshold=15 and 2 decks, defenders win with score=10 (<= minPoints=15 -> +1 bonus level)
        # Base levels for score=10 (< 30) is 2, +1 bonus = 3 -> 6 + 3 = 9
        game._score = 10
        game._end()
        self.assertEqual(9, players[0].level)

    def test_multiplayer_configs_4_to_8_divide_evenly(self) -> None:
        for seats in range(4, 9):
            with self.subTest(seats=seats):
                decks, kitty_size = game_config_for_players(seats)
                total = decks * 54
                self.assertEqual(0, (total - kitty_size) % seats)
                players = Players([Player(i, f"P{i}", f"s{i}") for i in range(seats)])
                room = Room(Event("s0", {"matchId": 0}))
                game = Game(players, room, 0, options={"autoDeal": True})
                self.assertEqual(kitty_size, len(game._deck))
                expected_hand = (total - kitty_size) // seats
                for i in range(seats):
                    self.assertEqual(expected_hand, len(players[i]._hand))

    def test_fluid_partnerships_reveal_defender_on_called_card(self) -> None:
        players = Players([Player(i, f"P{i}", f"s{i}") for i in range(5)])
        room = Room(Event("s0", {"matchId": 0}))
        game = Game(players, room, 0, options={"autoDeal": True})
        # Odd player count enforces fluid partnerships with solo defender initially
        self.assertEqual([0], players.defenders())
        # Call 1st Ace of Spades
        ev = CallPartnerEvent(
            "s0",
            {
                "matchId": 0,
                "playerId": 0,
                "calledCards": [{"suit": "S", "rank": 1, "occurrence": 1}],
            },
        )
        game.call_partner(ev, room)
        # Simulate player 2 playing Ace of Spades
        ace_spade = initialize([S5])[0]
        ace_spade.rank = 1
        game._check_partner_reveal(2, [ace_spade], room)
        self.assertEqual(sorted([0, 2]), sorted(players.defenders()))
