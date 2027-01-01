import random
from abc import ABC, abstractmethod
from collections import Counter
from dataclasses import dataclass, field

from abstractions import Card, Cards, Suit
from core import Order, Player, Trump
from core.format import Format
from core.trick import Trick


VALID_AI_DIFFICULTIES = ("easy", "medium", "hard")


@dataclass
class AIContext:
    """Optional table context enabling smarter team-aware & card-counting AI."""

    defenders: set[int] = field(default_factory=set)
    tricks: list[Trick] = field(default_factory=list)
    player_count: int = 4

    def is_teammate(self, my_pid: int, other_pid: int) -> bool:
        if my_pid == other_pid or not self.defenders:
            return False
        return (my_pid in self.defenders) == (other_pid in self.defenders)

    def opponent_void_suits(self, my_pid: int, order: Order) -> set[Suit]:
        """Infer non-trump suits in which at least one opponent has shown void."""
        voids: set[Suit] = set()
        for t in self.tricks:
            lead_pid = t._Trick__lead_pid
            if lead_pid not in t._plays:
                continue
            lead_fmt = t._plays[lead_pid]
            if lead_fmt.trumps:
                continue
            for pid, fmt in t._plays.items():
                if pid == my_pid or self.is_teammate(my_pid, pid):
                    continue
                if fmt.trumps or fmt.suit != lead_fmt.suit:
                    voids.add(lead_fmt.suit)
        return voids


class AIBase(ABC):
    """Base interface for SmoothJazz AI bot players."""

    @abstractmethod
    def choose_bid(
        self,
        hand: Cards,
        order: Order,
        current_trump: Trump,
        bidder_pid: int,
        my_pid: int,
    ) -> Cards | None:
        raise NotImplementedError

    @abstractmethod
    def choose_kitty(self, hand: Cards, order: Order, kitty_size: int) -> Cards:
        raise NotImplementedError

    @abstractmethod
    def choose_play(
        self,
        player: Player,
        order: Order,
        trick: Trick | None,
        legal_fallback: Cards,
        context: AIContext | None = None,
    ) -> Cards:
        raise NotImplementedError


class RookieAI(AIBase):
    """Level 1 (Easy / Stupidest): Plays naively with minimal strategy.

    - Bids only a single level card if no trump has been declared yet (never counter-bids).
    - Buries the first `kitty_size` cards arbitrarily without protecting points or trumps.
    - Leads random single cards and follows using naive legal choices.
    """

    def __init__(self, rng: random.Random | None = None) -> None:
        self._rng = rng or random.Random()

    def choose_bid(
        self,
        hand: Cards,
        order: Order,
        current_trump: Trump,
        bidder_pid: int,
        my_pid: int,
    ) -> Cards | None:
        if current_trump != Trump.NONE:
            return None
        for card in hand:
            if card.suit != Suit.JOKER and card.rank == order.trump_rank:
                return [card]
        return None

    def choose_kitty(self, hand: Cards, order: Order, kitty_size: int) -> Cards:
        return list(hand[:kitty_size])

    def choose_play(
        self,
        player: Player,
        order: Order,
        trick: Trick | None,
        legal_fallback: Cards,
        context: AIContext | None = None,
    ) -> Cards:
        hand = list(player._hand)
        if not hand:
            return []

        if trick is None or trick.ended:
            return [self._rng.choice(hand)]

        lead = trick._plays[trick._Trick__lead_pid]
        if lead.length == 1:
            suit_cards = player.cards_in_suit(order, lead.suit, lead.trumps)
            if suit_cards:
                return [self._rng.choice(suit_cards)]
            return [self._rng.choice(hand)]

        return legal_fallback


class AaronAI(AIBase):
    """Level 2 (Medium / Standard): Ported and modernized AaronAI bot.

    Preserves AaronAI's trump declaration and card-value kitty heuristics while
    enforcing full Sheng Ji suit/format rules for leading and following tricks.
    """

    @staticmethod
    def card_value(card: Card, order: Order) -> int:
        value = 14 if card.rank == 1 else card.rank
        if order.is_trump(card):
            value += 10000
        if card.rank in (10, 13):
            value += 20
        elif card.rank == 5:
            value += 10
        return value

    def choose_bid(
        self,
        hand: Cards,
        order: Order,
        current_trump: Trump,
        bidder_pid: int,
        my_pid: int,
    ) -> Cards | None:
        groups: dict[tuple[Suit, int], Cards] = {}
        for card in hand:
            if card.suit == Suit.JOKER or card.rank == order.trump_rank:
                groups.setdefault((card.suit, card.rank), []).append(card)

        if bidder_pid == my_pid:
            if current_trump == Trump.SINGLE and order.trump_suit != Suit.JOKER:
                same = groups.get((order.trump_suit, order.trump_rank), [])
                if len(same) >= 2:
                    return [same[1]]
            return None

        candidates: list[tuple[Trump, Cards]] = []
        for (suit, rank), cards in groups.items():
            if suit == Suit.JOKER and len(cards) >= 2:
                t = Trump.BIG_JOKER if rank == 2 else Trump.SMALL_JOKER
                if t > current_trump:
                    candidates.append((t, cards[:2]))
            elif suit != Suit.JOKER and rank == order.trump_rank:
                if len(cards) >= 2 and Trump.PAIR > current_trump:
                    candidates.append((Trump.PAIR, cards[:2]))
                elif Trump.SINGLE > current_trump:
                    candidates.append((Trump.SINGLE, cards[:1]))

        if not candidates:
            return None

        suit_counts = Counter(c.suit for c in hand if not order.is_trump(c))
        candidates.sort(
            key=lambda item: (item[0], suit_counts.get(item[1][0].suit, 0)),
            reverse=True,
        )
        return candidates[0][1]

    def choose_kitty(self, hand: Cards, order: Order, kitty_size: int) -> Cards:
        ranked = sorted(hand, key=lambda c: (self.card_value(c, order), -order.of(c)))
        return ranked[:kitty_size]

    def choose_play(
        self,
        player: Player,
        order: Order,
        trick: Trick | None,
        legal_fallback: Cards,
        context: AIContext | None = None,
    ) -> Cards:
        hand = list(player._hand)
        if not hand:
            return []

        if trick is None or trick.ended:
            non_trump_by_suit: dict[Suit, Cards] = {}
            trumps: Cards = []
            for card in hand:
                if order.is_trump(card):
                    trumps.append(card)
                else:
                    non_trump_by_suit.setdefault(card.suit, []).append(card)

            for cards in non_trump_by_suit.values():
                fmt = Format(order, cards)
                if fmt.tractors:
                    return list(fmt.tractors[0].cards)
                if fmt.pairs and fmt.pairs[0].highest.rank in (1, 13):
                    return list(fmt.pairs[0].cards)
                aces = [c for c in cards if c.rank == 1]
                if aces:
                    return [aces[0]]

            non_trumps = [c for cards in non_trump_by_suit.values() for c in cards]
            if non_trumps:
                non_trumps.sort(key=lambda c: (c.points, order.of(c)))
                return [non_trumps[0]]

            fmt = Format(order, trumps)
            if fmt.pairs:
                return list(fmt.pairs[-1].cards)
            trumps.sort(key=lambda c: -order.of(c))
            return [trumps[0]]

        lead = trick._plays[trick._Trick__lead_pid]
        if lead.length == 1:
            suit_cards = player.cards_in_suit(order, lead.suit, lead.trumps)
            winner = trick._plays[trick.winner_pid]
            if suit_cards:
                beaters = [c for c in suit_cards if Format(order, [c]).beats(winner)]
                if beaters and (
                    trick.score > 0 or any(c.points > 0 for c in suit_cards)
                ):
                    beaters.sort(key=lambda c: -order.of(c))
                    return [beaters[0]]
                suit_cards.sort(key=lambda c: (c.points, -order.of(c)))
                return [suit_cards[0]]
            if not lead.trumps and trick.score >= 10:
                trumps = player.cards_in_suit(order, Suit.JOKER, True)
                beaters = [
                    c
                    for c in trumps
                    if (not winner.trumps) or Format(order, [c]).beats(winner)
                ]
                if beaters:
                    beaters.sort(key=lambda c: -order.of(c))
                    return [beaters[0]]

        return legal_fallback


class MasterAI(AaronAI):
    """Level 3 (Hard / Smartest): Team-aware, void-creating, card-counting Sheng Ji AI.

    - Evaluates total suit length + high honors + pairs before bidding or counter-bidding.
    - Buries short weak off-suits completely to create immediate trumping voids while
      protecting point cards, Aces, pairs, and trumps.
    - Tracks opponent voids to avoid leading Aces into trumped suits.
    - Feeds high point cards (10/K/5) when a teammate is winning, ruffs point tricks
      with minimal winning trumps (including trump pairs vs pair leads), and dumps
      zero-point cards when losing.
    """

    def choose_bid(
        self,
        hand: Cards,
        order: Order,
        current_trump: Trump,
        bidder_pid: int,
        my_pid: int,
    ) -> Cards | None:
        groups: dict[tuple[Suit, int], Cards] = {}
        for card in hand:
            if card.suit == Suit.JOKER or card.rank == order.trump_rank:
                groups.setdefault((card.suit, card.rank), []).append(card)

        if bidder_pid == my_pid:
            if current_trump == Trump.SINGLE and order.trump_suit != Suit.JOKER:
                same = groups.get((order.trump_suit, order.trump_rank), [])
                if len(same) >= 2:
                    return [same[1]]
            return None

        def suit_strength(suit: Suit) -> float:
            if suit == Suit.JOKER:
                # No-trump is strong when holding multiple Aces and high pairs
                aces = sum(1 for c in hand if c.rank == 1)
                jokers = sum(1 for c in hand if c.suit == Suit.JOKER)
                return aces * 2.5 + jokers * 3.0
            cards_in_suit = [c for c in hand if c.suit == suit]
            aces = sum(1 for c in cards_in_suit if c.rank == 1)
            kings = sum(1 for c in cards_in_suit if c.rank == 13)
            pairs = sum(
                v // 2 for v in Counter(c.rank for c in cards_in_suit).values()
            )
            return len(cards_in_suit) * 1.5 + aces * 1.5 + kings * 0.8 + pairs * 1.5

        candidates: list[tuple[float, Trump, Cards]] = []
        for (suit, rank), cards in groups.items():
            strength = suit_strength(suit)
            if suit == Suit.JOKER and len(cards) >= 2:
                t = Trump.BIG_JOKER if rank == 2 else Trump.SMALL_JOKER
                if t > current_trump and strength >= 8.0:
                    candidates.append((strength + int(t) * 2, t, cards[:2]))
            elif suit != Suit.JOKER and rank == order.trump_rank:
                if len(cards) >= 2 and Trump.PAIR > current_trump:
                    candidates.append((strength + 4.0, Trump.PAIR, cards[:2]))
                elif Trump.SINGLE > current_trump and strength >= 5.0:
                    candidates.append((strength, Trump.SINGLE, cards[:1]))

        if not candidates:
            return None
        candidates.sort(key=lambda item: item[0], reverse=True)
        return candidates[0][2]

    def choose_kitty(self, hand: Cards, order: Order, kitty_size: int) -> Cards:
        # Count each non-trump suit and preserve pairs, Aces, point cards, and trumps
        suit_cards: dict[Suit, Cards] = {}
        for c in hand:
            if not order.is_trump(c):
                suit_cards.setdefault(c.suit, []).append(c)

        face_counts = Counter((c.suit, c.rank) for c in hand)

        def bury_priority(card: Card) -> tuple[int, int, int, int, int]:
            is_trump = 1 if order.is_trump(card) else 0
            # Strongly avoid burying points (5/10/K) unless forced
            points = card.points
            is_ace = 1 if card.rank == 1 else 0
            in_pair = 1 if face_counts[(card.suit, card.rank)] >= 2 else 0
            # Prefer burying shorter off-suits completely to create a trumping void!
            suit_len = len(suit_cards.get(card.suit, [])) if not is_trump else 99
            return (is_trump, points, is_ace, in_pair, suit_len, -order.of(card))[:5]

        ranked = sorted(
            hand,
            key=lambda c: (bury_priority(c), -order.of(c)),
        )
        return ranked[:kitty_size]

    def choose_play(
        self,
        player: Player,
        order: Order,
        trick: Trick | None,
        legal_fallback: Cards,
        context: AIContext | None = None,
    ) -> Cards:
        hand = list(player._hand)
        if not hand:
            return []

        void_suits = (
            context.opponent_void_suits(player.pid, order) if context else set()
        )

        # --- LEADING ---
        if trick is None or trick.ended:
            non_trump_by_suit: dict[Suit, Cards] = {}
            trumps: Cards = []
            for card in hand:
                if order.is_trump(card):
                    trumps.append(card)
                else:
                    non_trump_by_suit.setdefault(card.suit, []).append(card)

            # 1. Lead strong tractors/high pairs/Aces in suits where opponents are NOT known void
            safe_suits = [
                (s, cards)
                for s, cards in non_trump_by_suit.items()
                if s not in void_suits
            ]
            # Sort safe suits so strongest/shortest cashable honors come first
            for _, cards in safe_suits:
                fmt = Format(order, cards)
                if fmt.tractors:
                    return list(fmt.tractors[0].cards)
                if fmt.pairs and fmt.pairs[0].highest.rank in (1, 13, 12):
                    return list(fmt.pairs[0].cards)
                aces = [c for c in cards if c.rank == 1]
                if aces:
                    return [aces[0]]

            # 2. If holding strong trump majority (e.g., >= 7 trumps with high pairs), pull enemy trumps
            if len(trumps) >= 7:
                t_fmt = Format(order, trumps)
                if t_fmt.tractors:
                    return list(t_fmt.tractors[0].cards)
                if t_fmt.pairs:
                    return list(t_fmt.pairs[0].cards)

            # 3. Lead a safe low 0-point off-suit card (prefer suits opponents aren't void in)
            safe_non_trumps = [c for _, cards in safe_suits for c in cards]
            pool = safe_non_trumps or [
                c for cards in non_trump_by_suit.values() for c in cards
            ]
            if pool:
                pool.sort(key=lambda c: (c.points, -order.of(c)))
                return [pool[0]]

            # 4. Only trumps left: lead strongest tractor/pair or lowest trump
            fmt = Format(order, trumps)
            if fmt.tractors:
                return list(fmt.tractors[0].cards)
            if fmt.pairs:
                return list(fmt.pairs[0].cards)
            trumps.sort(key=lambda c: -order.of(c))
            return [trumps[0]]

        # --- FOLLOWING ---
        lead = trick._plays[trick._Trick__lead_pid]
        winner_pid = trick.winner_pid
        winner = trick._plays[winner_pid]
        teammate_winning = (
            context.is_teammate(player.pid, winner_pid) if context else False
        )
        players_acted = len(trick._plays)
        is_last = context is not None and players_acted == context.player_count - 1

        # Single-card follow
        if lead.length == 1:
            suit_cards = player.cards_in_suit(order, lead.suit, lead.trumps)
            if suit_cards:
                winner_is_ace = bool(
                    winner.units and winner.units[0].highest.rank == 1
                )
                if teammate_winning and (is_last or winner.trumps or winner_is_ace):
                    # Feed maximum points (10/K/5) to winning teammate!
                    suit_cards.sort(key=lambda c: (-c.points, -order.of(c)))
                    return [suit_cards[0]]
                if not teammate_winning:
                    beaters = [
                        c for c in suit_cards if Format(order, [c]).beats(winner)
                    ]
                    if beaters:
                        if is_last or trick.score >= 5:
                            # Win cheaply if last, or strongly if early on a point trick
                            beaters.sort(
                                key=lambda c: (-order.of(c) if is_last else order.of(c))
                            )
                            return [beaters[0]]
                        # Win cheaply to keep tempo when safe
                        beaters.sort(key=lambda c: -order.of(c))
                        return [beaters[0]]
                # Cannot beat or letting teammate win: dump lowest 0-point card
                suit_cards.sort(key=lambda c: (c.points, -order.of(c)))
                return [suit_cards[0]]

            # Void in led suit!
            non_trumps = [c for c in hand if not order.is_trump(c)]
            if teammate_winning:
                # Feed highest point off-suit card to winning teammate!
                feed_pool = non_trumps or hand
                feed_pool.sort(key=lambda c: (-c.points, -order.of(c)))
                return [feed_pool[0]]

            # Opponent is winning: ruff with minimal winning trump if points are at stake
            if not lead.trumps and trick.score >= 5:
                trumps = player.cards_in_suit(order, Suit.JOKER, True)
                beaters = [
                    c
                    for c in trumps
                    if (not winner.trumps) or Format(order, [c]).beats(winner)
                ]
                if beaters:
                    beaters.sort(key=lambda c: -order.of(c))
                    return [beaters[0]]

            # Otherwise slough lowest 0-point off-suit card
            slough_pool = non_trumps or hand
            slough_pool.sort(key=lambda c: (c.points, -order.of(c)))
            return [slough_pool[0]]

        # Pair follow (length == 2 with a pair led)
        if lead.length == 2 and lead.pairs:
            suit_cards = player.cards_in_suit(order, lead.suit, lead.trumps)
            if len(suit_cards) >= 2:
                my_fmt = Format(order, suit_cards)
                if my_fmt.pairs:
                    if not teammate_winning:
                        beating_pairs = [
                            p
                            for p in my_fmt.pairs
                            if Format(order, list(p.cards)).beats(winner)
                        ]
                        if beating_pairs and (trick.score >= 5 or is_last):
                            beating_pairs.sort(key=lambda p: -order.of(p.highest))
                            return list(beating_pairs[0].cards)
                    # Lowest pair (or point pair if teammate is winning)
                    pairs_sorted = sorted(
                        my_fmt.pairs,
                        key=lambda p: (
                            -sum(c.points for c in p.cards)
                            if teammate_winning
                            else sum(c.points for c in p.cards),
                            -order.of(p.highest),
                        ),
                    )
                    return list(pairs_sorted[0].cards)
                # No pairs in suit: feed points if teammate winning, else lowest 0-point
                suit_cards.sort(
                    key=lambda c: (
                        -c.points if teammate_winning else c.points,
                        -order.of(c),
                    )
                )
                return suit_cards[:2]

            # Completely void on a non-trump pair lead: ruff with trump pair if opponent winning points!
            if not suit_cards and not lead.trumps and not teammate_winning and trick.score >= 5:
                trumps = player.cards_in_suit(order, Suit.JOKER, True)
                t_fmt = Format(order, trumps)
                if t_fmt.pairs:
                    beating_pairs = [
                        p
                        for p in t_fmt.pairs
                        if (not winner.trumps) or Format(order, list(p.cards)).beats(winner)
                    ]
                    if beating_pairs:
                        beating_pairs.sort(key=lambda p: -order.of(p.highest))
                        return list(beating_pairs[0].cards)

        return legal_fallback


def create_ai(difficulty: str = "medium") -> AIBase:
    """Factory returning an AI bot instance for 'easy', 'medium', or 'hard'."""
    level = (difficulty or "medium").lower()
    if level == "easy":
        return RookieAI()
    if level == "hard":
        return MasterAI()
    return AaronAI()
