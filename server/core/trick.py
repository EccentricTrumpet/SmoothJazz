from abstractions import Cards, PlayerError, Suit
from core import Order, Player
from core.format import Format


# Logic for managing tricks comprising of a play from each player
class Trick:
    TOSS_PENALTY_POINTS = 10

    def __init__(self, num_players: int, order: Order) -> None:
        # Inputs
        self.__num_players = num_players
        self.__order = order

        # Private
        self.__lead_pid = -1

        # Protected for testing
        self._plays: dict[int, Format] = {}
        self._play_cards: dict[int, Cards] = {}

        # Public
        self.score = 0
        self.winner_pid = -1
        self.last_played_cards: Cards = []
        self.toss_failed = False
        self.toss_penalty = 0

    @property
    def ended(self) -> bool:
        return len(self._plays) == self.__num_players

    @property
    def winning_play(self) -> Format:
        return self._plays[self.winner_pid]

    def __resolve_format(
        self, player: Player, cards: Cards, other_players: list[Player] | None = None
    ) -> tuple[Format, Cards, bool]:
        # Must contain at least one card
        if len(cards) == 0:
            raise PlayerError("Invalid play", "Must play at least 1 card.")

        # Enforce leading play rules
        if self.__lead_pid == -1:
            format = Format(self.__order, cards)

            # Format must be suited
            if not format.suited:
                raise PlayerError("Invalid play", "Leading play must be suited.")

            # Enforce toss (甩牌) rules against opponents' hands
            if format.is_toss and other_players:
                failing = format.find_toss_failure([p._hand for p in other_players])
                if failing is not None:
                    forced_cards = list(failing.cards)
                    return Format(self.__order, forced_cards), forced_cards, True

            return format, cards, False

        lead = self._plays[self.__lead_pid]

        # Enforce follow length
        if len(cards) != lead.length:
            raise PlayerError("Invalid play", "Wrong number of cards.")

        # Enforce follow suit
        hand_cards = player.cards_in_suit(self.__order, lead.suit, lead.trumps)
        required_suit_cards = min(len(hand_cards), lead.length)
        format = Format(self.__order, cards)

        if len(format.cards_in_suit(lead.suit, lead.trumps)) < required_suit_cards:
            raise PlayerError("Invalid play", "Must follow suit.", hand_cards)

        # Partial or mismatched non-trump follow, format need not to be matched
        if not (
            # Need to check if format is all trumps
            format.trumps
            # Need to check if format matches lead suit and suit is not Suit.UNKNOWN
            or (format.suit == lead.suit and format.suit != Suit.UNKNOWN)
        ):
            return format, cards, False

        # Enforce follow trick format
        played_suit = (
            # If following non-trump with trumps, there's no need to enforce format.
            # To bypass the format check, pretend the cards played are the ones in hand.
            cards
            if not lead.trumps and format.trumps
            else player.cards_in_suit(self.__order, lead.suit, format.trumps)
        )

        try:
            lead.validate_follow(cards, played_suit)
        except PlayerError:
            lead.reset()
            raise

        # Inference successful
        format.reform(lead)
        lead.reset()
        return format, cards, False

    # Checks legality and update trick states
    def play(
        self, player: Player, cards: Cards, other_players: list[Player] | None = None
    ) -> None:
        # Resolve format
        format, actual_cards, toss_failed = self.__resolve_format(
            player, cards, other_players
        )
        self.last_played_cards = actual_cards
        self.toss_failed = toss_failed
        self.toss_penalty = Trick.TOSS_PENALTY_POINTS if toss_failed else 0

        # Remove played cards from player's hand
        player.play(actual_cards)

        # Update states
        self.score += sum([c.points for c in actual_cards])
        self._plays[player.pid] = format
        self._play_cards[player.pid] = list(actual_cards)

        # Update lead player id, if needed
        if self.__lead_pid == -1:
            self.__lead_pid = player.pid
            self.winner_pid = player.pid
            print("Leading play")
        else:
            # Resolve winning hand
            winner = self._plays[self.winner_pid]
            if not format.suited:
                print("Losing play: mixed suits")
            elif winner.trumps and not format.trumps:
                print("Losing play: did not follow trumps")
            elif not winner.trumps and not format.trumps and winner.suit != format.suit:
                print("Losing play: did not follow non trump suit")
            elif format.beats(winner):
                print("Winning play")
                self.winner_pid = player.pid

    def to_dict(self) -> dict:
        return {
            "numPlayers": self.__num_players,
            "leadPid": self.__lead_pid,
            "winnerPid": self.winner_pid,
            "score": self.score,
            "plays": {
                str(pid): [c.json() for c in cards]
                for pid, cards in self._play_cards.items()
            },
        }

    @classmethod
    def from_dict(cls, data: dict, order: Order) -> "Trick":
        from abstractions import Card

        trick = cls(int(data["numPlayers"]), order)
        trick.__lead_pid = int(data["leadPid"])
        trick.winner_pid = int(data["winnerPid"])
        trick.score = int(data["score"])
        for pid_str, raw_cards in data.get("plays", {}).items():
            pid = int(pid_str)
            cards = [
                Card(int(c["id"]), Suit(c["suit"]), int(c["rank"])) for c in raw_cards
            ]
            trick._play_cards[pid] = cards
            trick._plays[pid] = Format(order, cards)
        return trick
