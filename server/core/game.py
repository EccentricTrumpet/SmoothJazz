import random
from bisect import bisect_left, bisect_right

from abstractions import Card, Cards, CardsEvent, PlayerError, PlayerEvent, Room, Suit
from core import DECK_SIZE, DECK_THRESHOLD, KITTY_SIZE, LEVELS, SUIT_SIZE, Order, Trump
from core.players import Players
from core.trick import Trick
from core.updates import CardsUpdate, EndUpdate, GamePhase, StartUpdate, TeamUpdate


class Game:
    def __init__(
        self,
        players: Players,
        room: Room,
        lead: int,
        bid_team=False,
        options: dict | None = None,
    ) -> None:
        # Inputs
        self.__players = players
        self.__bid_team = bid_team
        self._options = options or {}

        # Match options (#55)
        self._auto_deal: bool = bool(self._options.get("autoDeal", False))
        self._chao_di: bool = bool(self._options.get("chaoDi", False))
        self._no_trump_crossing: bool = bool(self._options.get("noTrumpCrossing", True))
        self._points_threshold: int = int(
            self._options.get("pointsThreshold", DECK_THRESHOLD)
        )
        self._min_points: int = int(self._options.get("minPoints", 0))
        self._kitty_multiplier: str = str(
            self._options.get("kittyMultiplier", "exponential")
        )

        # Protected for testing
        self._kitty_pid = lead
        self._active_pid = lead
        self._score = 0
        self._kitty: Cards = []
        self._tricks: list[Trick] = []
        self._deck: Cards = []

        # Private
        self.__decks = len(players) // 2
        self.__bidder_pid = -1
        self.__trump = Trump.NONE
        self.__order = Order(self.__players[lead].level)
        self.__ready_pids: set[int] = set()

        # Public
        self.phase = GamePhase.DRAW
        self.next_pid = -1

        indices = list(range(self.__decks * DECK_SIZE))
        random.shuffle(indices)  # Pre-shuffle indices it won't match card order
        suits = list(Suit)

        for i, index in enumerate(indices):
            suit, rank = divmod(i % DECK_SIZE, SUIT_SIZE)
            self._deck.append(Card(index, suits[suit], rank + 1))
        random.shuffle(self._deck)

        self.__players.assign_fixed_team(lead)
        room.public("start", StartUpdate(lead, len(indices), self.__order.trump_rank))
        room.public("team", TeamUpdate(lead, self.__players.defenders()))

        if self._auto_deal and len(self._deck) > KITTY_SIZE:
            self._auto_deal_hands(room)

    def _auto_deal_hands(self, room: Room) -> None:
        all_players = self.__players.all()
        if not all_players:
            return
        dealt: dict[int, Cards] = {p.pid: [] for p in all_players}
        pid = self._active_pid
        while len(self._deck) > KITTY_SIZE:
            dealt[pid].append(self._deck.pop())
            pid = self.__players.next(pid)
        self._active_pid = self._kitty_pid
        for player in all_players:
            cards = dealt[player.pid]
            if cards:
                player.draw(cards)
                room.secret_to(
                    "draw",
                    player.sid,
                    CardsUpdate(
                        player.pid, cards, self._active_pid, phase=self.phase
                    ),
                )

    def __ensure_valid_event(self, phase: GamePhase, pid: int | None = None) -> None:
        if phase != self.phase:
            raise PlayerError("Invalid action", "You can't do that right now.")
        if pid is not None and pid != self._active_pid:
            raise PlayerError("Invalid action", "It's not your turn.")

    def draw(self, event: PlayerEvent, room: Room) -> None:
        self.__ensure_valid_event(GamePhase.DRAW, event.pid)

        # Draw cards
        count = 1 if len(self._deck) > KITTY_SIZE else KITTY_SIZE
        cards = [self._deck.pop() for _ in range(count)]
        self.__players[event.pid].draw(cards)

        # Update states
        if len(self._deck) == 0:
            self.phase = GamePhase.KITTY
        elif len(self._deck) == KITTY_SIZE:
            self._active_pid = self._kitty_pid
        else:
            self._active_pid = self.__players.next(self._active_pid)

        room.secret(
            "draw", CardsUpdate(event.pid, cards, self._active_pid, phase=self.phase)
        )

    def bid(self, event: CardsEvent, room: Room) -> None:
        is_chao_di = (
            self._chao_di
            and self.phase == GamePhase.PLAY
            and len(self._tricks) == 0
            and len(self._kitty) == KITTY_SIZE
        )
        if not is_chao_di:
            self.__ensure_valid_event(GamePhase.DRAW)
        trump = self.__order.trump_type(event.cards)

        if trump == Trump.NONE:
            raise PlayerError("Invalid bid", "You must bid trump ranks or joker pairs.")

        if is_chao_di:
            if trump < Trump.PAIR or trump <= self.__trump:
                raise PlayerError(
                    "Invalid chao di",
                    "Chao di requires a stronger trump pair or joker pair.",
                )
            self.__order.reset(event.cards[0].suit)
            self.__trump, self.__bidder_pid = trump, event.pid
            swapped = list(self._kitty)
            self._kitty = []
            self.__players[event.pid].draw(swapped)
            self._active_pid = event.pid
            self.phase = GamePhase.KITTY
            room.public("bid", CardsUpdate(event.pid, event.cards, next_pid=self._active_pid))
            room.secret_to(
                "chao_di",
                self.__players[event.pid].sid,
                CardsUpdate(event.pid, swapped, self._active_pid, phase=self.phase),
            )
            return

        if self.__bidder_pid != event.pid:
            # If bidder is different from current bidder, trumps must be of a higher priority
            if trump <= self.__trump:
                raise PlayerError("Invalid bid", "Your bid wasn't high enough.")
        else:
            # If bidder is same as current bidder, only allow fortify
            if (
                self.__trump != Trump.SINGLE
                or trump != Trump.SINGLE
                or self.__order.trump_suit != event.cards[0].suit
            ):
                raise PlayerError("Invalid bid", "You can only fortify your bid.")
            trump = Trump.PAIR

        # Update states
        self.__order.reset(event.cards[0].suit)
        self.__trump, self.__bidder_pid = trump, event.pid

        if self.__bid_team:
            self._kitty_pid = event.pid
            if len(self._deck) == KITTY_SIZE:
                self._active_pid = event.pid
            self.__players.assign_fixed_team(event.pid)
            room.public("team", TeamUpdate(event.pid, self.__players.defenders()))

        next_pid = self._active_pid if len(self._deck) == KITTY_SIZE else None
        room.public("bid", CardsUpdate(event.pid, event.cards, next_pid=next_pid))

    def kitty(self, event: CardsEvent, room: Room) -> None:
        self.__ensure_valid_event(GamePhase.KITTY, event.pid)

        # Number of cards must be correct
        if len(event.cards) != KITTY_SIZE:
            raise PlayerError("Invalid kitty", "Wrong number of cards.")

        # Hide kitty
        self.__players[event.pid].play(event.cards)
        self._kitty = event.cards

        # Update states (lead play starts from original kitty_pid)
        self.phase = GamePhase.PLAY
        self._active_pid = self._kitty_pid
        room.secret(
            "kitty",
            CardsUpdate(event.pid, event.cards, self._active_pid, phase=self.phase),
        )

    # Update ending state and return final kitty play update
    def _end(self) -> CardsUpdate:
        self.phase, kitty_pid = GamePhase.END, self._kitty_pid

        # Add kitty score
        if (trick := self._tricks[-1]).winner_pid in self.__players.attackers():
            multiple = 2
            if len((winner := trick.winning_play).tractors) > 0:
                max_pairs = max(len(t.pairs) for t in winner.tractors)
                if self._kitty_multiplier == "linear":
                    multiple = 2 * (1 + max_pairs)
                else:
                    multiple = 2 ** (1 + max_pairs)
            elif len(winner.pairs) > 0:
                multiple = 4
            self._score += multiple * sum(c.points for c in self._kitty)

        # Update level up players and resolve next lead player
        threshold = self._points_threshold * self.__decks
        is_no_trump = self.__order.trump_suit == Suit.JOKER
        block_crossing = is_no_trump and not self._no_trump_crossing

        if self._score >= 2 * threshold:
            # Attackers win
            levels = (self._score - 2 * threshold) // threshold
            self.next_pid = self.__players.next(kitty_pid)
            for attacker in self.__players.attackers():
                player = self.__players[attacker]
                # Bisect left: lowest level >= player's level
                max_level = LEVELS[bisect_left(LEVELS, player.level)]
                player.level = min(max_level, player.level + levels)
        else:
            # Defenders win
            levels = (
                3 + (0 - self._score) // threshold
                if self._score <= 0
                else 2 if self._score < threshold else 1
            )
            if self._min_points > 0 and self._score <= self._min_points:
                levels += 1
            self.next_pid = self.__players.next(kitty_pid, 2)
            for defender in self.__players.defenders():
                player = self.__players[defender]
                if block_crossing:
                    # Cannot cross boss/milestone level on no-trump if disabled
                    max_level = LEVELS[bisect_left(LEVELS, player.level)]
                else:
                    # Bisect right: lowest level > player's level
                    max_level = LEVELS[bisect_right(LEVELS, player.level)]
                player.level = min(max_level, player.level + levels)

        return CardsUpdate(kitty_pid, self._kitty, self.next_pid, score=self._score)

    def play(self, event: CardsEvent, room: Room) -> None:
        self.__ensure_valid_event(GamePhase.PLAY, event.pid)

        # Create new trick if needed
        if len(self._tricks) == 0 or self._tricks[-1].ended:
            self._tricks.append(Trick(len(self.__players), self.__order))

        # Process play event and play cards from player's hands
        player = self.__players[event.pid]
        other_players = [p for p in self.__players.all() if p.pid != event.pid]
        trick = self._tricks[-1]
        trick.play(player, event.cards, other_players)

        played_cards = trick.last_played_cards or event.cards
        if trick.toss_failed:
            if event.pid in self.__players.defenders():
                self._score += trick.toss_penalty
            else:
                self._score = max(0, self._score - trick.toss_penalty)
            room.reply(
                "error",
                PlayerError(
                    "Toss failed",
                    f"Another player holds a higher card in that suit. Forced to play the lowest failing unit ({trick.toss_penalty} pt penalty).",
                    played_cards,
                ),
            )

        # Update play states
        self._active_pid = self.__players.next(self._active_pid)
        update = CardsUpdate(event.pid, played_cards, self._active_pid, trick.winner_pid)

        if not trick.ended:
            return room.public("play", update)

        # Update play states if trick ended
        if trick.winner_pid in self.__players.attackers():
            self._score += trick.score
        update.score = self._score
        update.next_pid = self._active_pid = trick.winner_pid

        if player.has_cards():
            return room.public("play", update)

        # Update game states on end
        room.public("end", EndUpdate(update, self._end(), self.__players))

    def ready(self, pid: int) -> bool:
        self.__ensure_valid_event(GamePhase.END)
        if self.__players[pid].level < LEVELS[-1]:
            self.__ready_pids.add(pid)
        return len(self.__ready_pids) == len(self.__players)
