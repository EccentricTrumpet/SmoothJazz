from abc import ABC, abstractmethod
from collections import Counter

from abstractions import Card, Cards, Suit
from core import Order, Player, Trump
from core.format import Format
from core.trick import Trick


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
    ) -> Cards:
        raise NotImplementedError


class AaronAI(AIBase):
    """Ported and modernized AaronAI bot (from legacy/backend/ai.py).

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
        # Group trump-rank and joker cards by (suit, rank)
        groups: dict[tuple[Suit, int], Cards] = {}
        for card in hand:
            if card.suit == Suit.JOKER or card.rank == order.trump_rank:
                groups.setdefault((card.suit, card.rank), []).append(card)

        # Fortify own single bid if possible
        if bidder_pid == my_pid:
            if current_trump == Trump.SINGLE and order.trump_suit != Suit.JOKER:
                same = groups.get((order.trump_suit, order.trump_rank), [])
                if len(same) >= 2:
                    return [same[1]]
            return None

        # Prefer strongest legal upgrade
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

        # Choose candidate whose suit we hold the most cards in
        suit_counts = Counter(c.suit for c in hand if not order.is_trump(c))
        candidates.sort(
            key=lambda item: (item[0], suit_counts.get(item[1][0].suit, 0)),
            reverse=True,
        )
        return candidates[0][1]

    def choose_kitty(self, hand: Cards, order: Order, kitty_size: int) -> Cards:
        # Sort ascending by AaronAI's heuristic card value (non-trumps & low non-point cards first)
        ranked = sorted(hand, key=lambda c: (self.card_value(c, order), -order.of(c)))
        return ranked[:kitty_size]

    def choose_play(
        self,
        player: Player,
        order: Order,
        trick: Trick | None,
        legal_fallback: Cards,
    ) -> Cards:
        hand = list(player._hand)
        if not hand:
            return []

        # Leading play
        if trick is None or trick.ended:
            # Group by suit (non-trumps vs trumps)
            non_trump_by_suit: dict[Suit, Cards] = {}
            trumps: Cards = []
            for card in hand:
                if order.is_trump(card):
                    trumps.append(card)
                else:
                    non_trump_by_suit.setdefault(card.suit, []).append(card)

            # 1. Lead a high non-trump pair or Ace if available
            for cards in non_trump_by_suit.values():
                fmt = Format(order, cards)
                if fmt.tractors:
                    return list(fmt.tractors[0].cards)
                if fmt.pairs and fmt.pairs[0].highest.rank in (1, 13):
                    return list(fmt.pairs[0].cards)
                aces = [c for c in cards if c.rank == 1]
                if aces:
                    return [aces[0]]

            # 2. Lead a non-trump single (avoid leading point cards when possible)
            non_trumps = [c for cards in non_trump_by_suit.values() for c in cards]
            if non_trumps:
                non_trumps.sort(key=lambda c: (c.points, order.of(c)))
                return [non_trumps[0]]

            # 3. Only trumps left: lead lowest trump pair or single
            fmt = Format(order, trumps)
            if fmt.pairs:
                return list(fmt.pairs[-1].cards)
            trumps.sort(key=lambda c: -order.of(c))
            return [trumps[0]]

        # Following play: try to win single-card tricks if points are at stake
        lead = trick._plays[trick._Trick__lead_pid]
        if lead.length == 1:
            suit_cards = player.cards_in_suit(order, lead.suit, lead.trumps)
            winner = trick._plays[trick.winner_pid]
            if suit_cards:
                beaters = [
                    c
                    for c in suit_cards
                    if Format(order, [c]).beats(winner)
                ]
                if beaters and (trick.score > 0 or any(c.points > 0 for c in suit_cards)):
                    # Play cheapest card that still wins
                    beaters.sort(key=lambda c: -order.of(c))
                    return [beaters[0]]
                # Otherwise duck with lowest non-point card in suit
                suit_cards.sort(key=lambda c: (c.points, -order.of(c)))
                return [suit_cards[0]]
            # Void in lead suit: trump if points on table and we have trumps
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
