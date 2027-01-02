import random
import time
from bisect import bisect_left, bisect_right

from abstractions import (
    CallPartnerEvent,
    Card,
    Cards,
    CardsEvent,
    PlayerError,
    PlayerEvent,
    Room,
    Suit,
)
from core import (
    DECK_SIZE,
    DECK_THRESHOLD,
    LEVELS,
    SUIT_SIZE,
    Order,
    Trump,
    game_config_for_players,
)
from core.ai import AIBase, AIContext, create_ai
from core.format import Format
from core.players import Players
from core.trick import Trick
from core.updates import (
    CardsUpdate,
    EndUpdate,
    GamePhase,
    StartUpdate,
    TeamUpdate,
    TimerUpdate,
)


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
        self._fluid_partnerships: bool = (
            bool(self._options.get("fluidPartnerships", False))
            or len(players) % 2 == 1
        )
        self._turn_timeout: int = max(0, int(self._options.get("turnTimeout", 0)))
        self._ai_difficulty: str = str(self._options.get("aiDifficulty", "medium"))
        self.turn_deadline: float | None = None
        self._bid_grace_until: float = 0.0

        # Protected for testing
        self._kitty_pid = lead
        self._active_pid = lead
        self._score = 0
        self._kitty: Cards = []
        self._tricks: list[Trick] = []
        self._deck: Cards = []

        # Private
        self.__decks, self._kitty_size = game_config_for_players(len(players))
        self.__bidder_pid = -1
        self.__trump = Trump.NONE
        self.__order = Order(self.__players[lead].level)
        self.__ready_pids: set[int] = set()
        self._called_cards: list[dict] = []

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

        if self._fluid_partnerships:
            self.__players.assign_solo_defender(lead)
        else:
            self.__players.assign_fixed_team(lead)
        room.public("start", StartUpdate(lead, len(indices), self.__order.trump_rank))
        room.public(
            "team",
            TeamUpdate(lead, self.__players.defenders(), self._called_cards or None),
        )

        if self._auto_deal and len(self._deck) > self._kitty_size:
            self._auto_deal_hands(room)
            if any(not p.is_ai for p in self.__players.all()):
                self._bid_grace_until = time.time() + 3.5
        self._reset_timer(room)

    def _reset_timer(self, room: Room | None = None) -> None:
        if self._turn_timeout > 0 and self.phase in (
            GamePhase.DRAW,
            GamePhase.KITTY,
            GamePhase.PLAY,
        ):
            self.turn_deadline = time.time() + self._turn_timeout
        else:
            self.turn_deadline = None
        if room is not None and self._turn_timeout > 0:
            room.public(
                "timer",
                TimerUpdate(self._active_pid, self._turn_timeout, self.turn_deadline),
            )

    def compute_legal_play(self, pid: int) -> Cards:
        """Compute a guaranteed-legal play for the given player in PLAY phase."""
        player = self.__players[pid]
        hand = list(player._hand)
        if not hand:
            return []
        order = self.__order
        # Leading play: pick lowest-priority single card
        if not self._tricks or self._tricks[-1].ended:
            hand_sorted = sorted(hand, key=lambda c: -order.of(c))
            return [hand_sorted[0]]

        trick = self._tricks[-1]
        lead = trick._plays[trick._Trick__lead_pid]
        suit_cards = player.cards_in_suit(order, lead.suit, lead.trumps)

        if len(suit_cards) <= lead.length:
            chosen = list(suit_cards)
            if len(chosen) < lead.length:
                chosen_ids = {c.id for c in chosen}
                remaining = sorted(
                    [c for c in hand if c.id not in chosen_ids],
                    key=lambda c: (c.points, -order.of(c)),
                )
                chosen.extend(remaining[: lead.length - len(chosen)])
            return chosen

        # Must follow suit AND match lead format units (tractors -> pairs -> singles)
        hand_dict = {c.id: c for c in suit_cards}
        chosen: Cards = []
        stack = [unit for unit in reversed(lead.units)]
        while stack:
            unit = stack.pop()
            hand_fmt = Format(order, list(hand_dict.values()))
            matches = unit._matches(hand_fmt.units, order)
            if matches:
                # Pick lowest-ranking legal matching unit
                pick_unit = matches[-1]
                for card in pick_unit.cards:
                    if card.id in hand_dict:
                        chosen.append(hand_dict.pop(card.id))
            else:
                stack.extend(reversed(unit.decompose()))
        if len(chosen) < lead.length:
            rem = sorted(hand_dict.values(), key=lambda c: -order.of(c))
            chosen.extend(rem[: lead.length - len(chosen)])
        return chosen[: lead.length]

    def pick_lowest_kitty(self, pid: int) -> Cards:
        """Pick _kitty_size lowest-value non-trump, non-point cards to bury."""
        hand = list(self.__players[pid]._hand)
        order = self.__order

        def card_value(c: Card) -> tuple[int, int, int]:
            is_trump = 1 if order.is_trump(c) else 0
            return (is_trump, c.points, -order.of(c))

        hand.sort(key=card_value)
        return hand[: self._kitty_size]

    def apply_timeout(self, match_id: int, room: Room, now: float | None = None) -> bool:
        """Auto-perform a legal action if the current turn timer has expired."""
        if self._turn_timeout <= 0 or self.turn_deadline is None:
            return False
        current = time.time() if now is None else now
        if current < self.turn_deadline:
            return False
        pid = self._active_pid
        sid = self.__players[pid].sid
        if self.phase == GamePhase.DRAW:
            self.draw(PlayerEvent(sid, {"matchId": match_id, "playerId": pid}), room)
            return True
        if self.phase == GamePhase.KITTY:
            cards = self.pick_lowest_kitty(pid)
            self.kitty(
                CardsEvent(
                    sid,
                    {
                        "matchId": match_id,
                        "playerId": pid,
                        "cards": [c.json() for c in cards],
                    },
                ),
                room,
            )
            return True
        if self.phase == GamePhase.PLAY:
            cards = self.compute_legal_play(pid)
            if cards:
                self.play(
                    CardsEvent(
                        sid,
                        {
                            "matchId": match_id,
                            "playerId": pid,
                            "cards": [c.json() for c in cards],
                        },
                    ),
                    room,
                )
                return True
        return False

    def step_ai(self, match_id: int, room: Room, bot: AIBase | None = None) -> bool:
        """Execute a single AI action if an AI player should act right now."""
        ai = bot if bot is not None else create_ai(self._ai_difficulty)

        # During DRAW phase, let AI players bid trump once if they hold a good bid
        if self.phase == GamePhase.DRAW and self.__trump == Trump.NONE:
            for p in self.__players.all():
                if p.is_ai and p._hand:
                    bid_cards = ai.choose_bid(
                        p._hand, self.__order, self.__trump, self.__bidder_pid, p.pid
                    )
                    if bid_cards:
                        try:
                            self.bid(
                                CardsEvent(
                                    p.sid,
                                    {
                                        "matchId": match_id,
                                        "playerId": p.pid,
                                        "cards": [c.json() for c in bid_cards],
                                    },
                                ),
                                room,
                            )
                            return True
                        except PlayerError:
                            pass

        # In END phase, auto-ready AI players so human players don't wait on bots
        if self.phase == GamePhase.END:
            for p in self.__players.all():
                if p.is_ai and p.pid not in self.__ready_pids:
                    self.__ready_pids.add(p.pid)
                    return False
            return False

        active = self.__players[self._active_pid]
        if not active.is_ai:
            return False

        pid = active.pid
        if self.phase == GamePhase.DRAW:
            if (
                len(self._deck) == self._kitty_size
                and any(not p.is_ai for p in self.__players.all())
                and time.time() < getattr(self, "_bid_grace_until", 0.0)
            ):
                return False
            self.draw(PlayerEvent(active.sid, {"matchId": match_id, "playerId": pid}), room)
            return True

        if self.phase == GamePhase.KITTY:
            cards = ai.choose_kitty(active._hand, self.__order, self._kitty_size)
            self.kitty(
                CardsEvent(
                    active.sid,
                    {
                        "matchId": match_id,
                        "playerId": pid,
                        "cards": [c.json() for c in cards],
                    },
                ),
                room,
            )
            return True

        if self.phase == GamePhase.PLAY:
            current_trick = (
                self._tricks[-1]
                if self._tricks and not self._tricks[-1].ended
                else None
            )
            fallback = self.compute_legal_play(pid)
            ctx = AIContext(
                defenders=set(self.__players.defenders()),
                tricks=list(self._tricks[:-1] if current_trick else self._tricks),
                player_count=len(self.__players),
            )
            chosen = ai.choose_play(
                active, self.__order, current_trick, fallback, context=ctx
            )
            try:
                self.play(
                    CardsEvent(
                        active.sid,
                        {
                            "matchId": match_id,
                            "playerId": pid,
                            "cards": [c.json() for c in chosen],
                        },
                    ),
                    room,
                )
            except PlayerError:
                self.play(
                    CardsEvent(
                        active.sid,
                        {
                            "matchId": match_id,
                            "playerId": pid,
                            "cards": [c.json() for c in fallback],
                        },
                    ),
                    room,
                )
            return True

        return False

    def _auto_deal_hands(self, room: Room) -> None:
        all_players = self.__players.all()
        if not all_players:
            return
        dealt: dict[int, Cards] = {p.pid: [] for p in all_players}
        pid = self._active_pid
        while len(self._deck) > self._kitty_size:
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
        count = 1 if len(self._deck) > self._kitty_size else self._kitty_size
        cards = [self._deck.pop() for _ in range(count)]
        self.__players[event.pid].draw(cards)

        # Update states
        if len(self._deck) == 0:
            self.phase = GamePhase.KITTY
        elif len(self._deck) == self._kitty_size:
            self._active_pid = self._kitty_pid
        else:
            self._active_pid = self.__players.next(self._active_pid)

        room.secret(
            "draw", CardsUpdate(event.pid, cards, self._active_pid, phase=self.phase)
        )
        self._reset_timer(room)

    def bid(self, event: CardsEvent, room: Room) -> None:
        is_chao_di = (
            self._chao_di
            and self.phase == GamePhase.PLAY
            and len(self._tricks) == 0
            and len(self._kitty) == self._kitty_size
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
            if len(self._deck) == self._kitty_size:
                self._active_pid = event.pid
            if self._fluid_partnerships:
                self.__players.assign_solo_defender(event.pid)
            else:
                self.__players.assign_fixed_team(event.pid)
            room.public(
                "team",
                TeamUpdate(
                    event.pid, self.__players.defenders(), self._called_cards or None
                ),
            )

        next_pid = self._active_pid if len(self._deck) == self._kitty_size else None
        if len(self._deck) == self._kitty_size and any(
            not p.is_ai for p in self.__players.all()
        ):
            self._bid_grace_until = time.time() + 3.0
        room.public("bid", CardsUpdate(event.pid, event.cards, next_pid=next_pid))

    def call_partner(self, event: CallPartnerEvent, room: Room) -> None:
        if not self._fluid_partnerships:
            raise PlayerError("Invalid action", "Fluid partnerships are not enabled.")
        if event.pid != self._kitty_pid:
            raise PlayerError("Invalid action", "Only the kitty player can call partners.")
        if len(self._tricks) > 0:
            raise PlayerError("Invalid action", "Partners must be called before the first trick.")
        needed = max(1, (len(self.__players) // 2) - 1)
        if len(event.called_cards) == 0 or len(event.called_cards) > needed:
            raise PlayerError(
                "Invalid partner call",
                f"Must call between 1 and {needed} partner card(s).",
            )
        self._called_cards = [
            {
                "suit": str(item["suit"]),
                "rank": int(item["rank"]),
                "occurrence": int(item["occurrence"]),
                "seen": 0,
                "found": False,
            }
            for item in event.called_cards
        ]
        room.public(
            "team",
            TeamUpdate(self._kitty_pid, self.__players.defenders(), self._called_cards),
        )

    def _ensure_default_called_cards(self, room: Room) -> None:
        if not self._fluid_partnerships or self._called_cards:
            return
        needed = max(1, (len(self.__players) // 2) - 1)
        non_trumps = [s for s in Order.SUITS if s != self.__order.trump_suit]
        rank = 1 if self.__order.trump_rank != 1 else 13
        self._called_cards = [
            {
                "suit": str(non_trumps[i % len(non_trumps)]),
                "rank": rank,
                "occurrence": 1,
                "seen": 0,
                "found": False,
            }
            for i in range(needed)
        ]
        room.public(
            "team",
            TeamUpdate(self._kitty_pid, self.__players.defenders(), self._called_cards),
        )

    def _check_partner_reveal(self, pid: int, cards: Cards, room: Room) -> None:
        if not self._fluid_partnerships or not self._called_cards:
            return
        revealed = False
        for card in cards:
            for call in self._called_cards:
                if (
                    not call["found"]
                    and str(card.suit) == call["suit"]
                    and card.rank == call["rank"]
                ):
                    call["seen"] += 1
                    if call["seen"] >= call["occurrence"]:
                        call["found"] = True
                        self.__players.add_defender(pid)
                        revealed = True
        if revealed:
            room.public(
                "team",
                TeamUpdate(
                    self._kitty_pid, self.__players.defenders(), self._called_cards
                ),
            )

    def kitty(self, event: CardsEvent, room: Room) -> None:
        self.__ensure_valid_event(GamePhase.KITTY, event.pid)

        # Number of cards must be correct
        if len(event.cards) != self._kitty_size:
            raise PlayerError(
                "Invalid kitty", f"Wrong number of cards (expected {self._kitty_size})."
            )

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
        self._reset_timer(room)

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
            self.next_pid = (
                self.__players.next_defender(kitty_pid)
                if self._fluid_partnerships or len(self.__players) != 4
                else self.__players.next(kitty_pid, 2)
            )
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

        # Ensure partner card(s) are called before first trick starts
        if len(self._tricks) == 0:
            self._ensure_default_called_cards(room)

        # Create new trick if needed
        if len(self._tricks) == 0 or self._tricks[-1].ended:
            self._tricks.append(Trick(len(self.__players), self.__order))

        # Process play event and play cards from player's hands
        player = self.__players[event.pid]
        other_players = [p for p in self.__players.all() if p.pid != event.pid]
        trick = self._tricks[-1]
        trick.play(player, event.cards, other_players)

        played_cards = trick.last_played_cards or event.cards
        self._check_partner_reveal(event.pid, played_cards, room)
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
            room.public("play", update)
            self._reset_timer(room)
            return

        # Update play states if trick ended
        if trick.winner_pid in self.__players.attackers():
            self._score += trick.score
        update.score = self._score
        update.next_pid = self._active_pid = trick.winner_pid

        if player.has_cards():
            room.public("play", update)
            self._reset_timer(room)
            return

        # Update game states on end
        room.public("end", EndUpdate(update, self._end(), self.__players))
        self._reset_timer(room)

    def ready(self, pid: int) -> bool:
        self.__ensure_valid_event(GamePhase.END)
        if self.__players[pid].level < LEVELS[-1]:
            self.__ready_pids.add(pid)
        return len(self.__ready_pids) == len(self.__players)

    def sync_state(self, viewer_pid: int, debug: bool = False) -> dict:
        """Build a full board state snapshot for a reconnecting/resuming player."""
        current_trick = (
            self._tricks[-1]
            if self._tricks and not self._tricks[-1].ended
            else None
        )
        players_payload = []
        for p in self.__players.all():
            secret = not debug and p.pid != viewer_pid
            play_cards = (
                current_trick._play_cards.get(p.pid, [])
                if current_trick is not None
                else []
            )
            players_payload.append(
                {
                    **p.json(),
                    "hand": [c.json(secret) for c in p._hand],
                    "play": [c.json(False) for c in play_cards],
                }
            )

        kitty_secret = (
            not debug
            and self.phase != GamePhase.END
            and viewer_pid != self._kitty_pid
        )
        return {
            "viewerPid": viewer_pid,
            "gamePhase": int(self.phase),
            "activePid": self._active_pid,
            "kittyPid": self._kitty_pid,
            "winnerPid": current_trick.winner_pid if current_trick is not None else -1,
            "score": self._score,
            "defenders": self.__players.defenders(),
            "calledCards": self._called_cards,
            "totalCards": self.__decks * DECK_SIZE,
            "trumpRank": self.__order.trump_rank,
            "trumpSuit": str(self.__order.trump_suit),
            "deck": [c.json(True) for c in self._deck],
            "kitty": [c.json(kitty_secret) for c in self._kitty],
            "players": players_payload,
            "turnTimeout": self._turn_timeout,
            "turnDeadline": self.turn_deadline,
        }

    def to_dict(self) -> dict:
        return {
            "options": self._options,
            "bidTeam": self.__bid_team,
            "kittyPid": self._kitty_pid,
            "activePid": self._active_pid,
            "score": self._score,
            "kitty": [c.json() for c in self._kitty],
            "deck": [c.json() for c in self._deck],
            "tricks": [t.to_dict() for t in self._tricks],
            "decks": self.__decks,
            "kittySize": self._kitty_size,
            "bidderPid": self.__bidder_pid,
            "trump": int(self.__trump),
            "trumpSuit": str(self.__order.trump_suit),
            "trumpRank": self.__order.trump_rank,
            "readyPids": list(self.__ready_pids),
            "calledCards": self._called_cards,
            "phase": int(self.phase),
            "nextPid": self.next_pid,
        }

    @classmethod
    def from_dict(cls, data: dict, players: Players) -> "Game":
        game = cls.__new__(cls)
        game._Game__players = players
        game._Game__bid_team = bool(data.get("bidTeam", False))
        game._options = dict(data.get("options", {}))
        game._auto_deal = bool(game._options.get("autoDeal", False))
        game._chao_di = bool(game._options.get("chaoDi", False))
        game._no_trump_crossing = bool(game._options.get("noTrumpCrossing", True))
        game._points_threshold = int(
            game._options.get("pointsThreshold", DECK_THRESHOLD)
        )
        game._min_points = int(game._options.get("minPoints", 0))
        game._kitty_multiplier = str(
            game._options.get("kittyMultiplier", "exponential")
        )
        game._fluid_partnerships = (
            bool(game._options.get("fluidPartnerships", False))
            or len(players) % 2 == 1
        )
        game._turn_timeout = max(0, int(game._options.get("turnTimeout", 0)))
        game._ai_difficulty = str(game._options.get("aiDifficulty", "medium"))
        game.turn_deadline = None
        game._kitty_pid = int(data["kittyPid"])
        game._active_pid = int(data["activePid"])
        game._score = int(data["score"])
        game._kitty = [
            Card(int(c["id"]), Suit(c["suit"]), int(c["rank"]))
            for c in data.get("kitty", [])
        ]
        game._deck = [
            Card(int(c["id"]), Suit(c["suit"]), int(c["rank"]))
            for c in data.get("deck", [])
        ]
        game._Game__decks = int(data.get("decks", max(1, len(players) // 2)))
        game._kitty_size = int(data.get("kittySize", 8))
        game._Game__bidder_pid = int(data.get("bidderPid", -1))
        game._Game__trump = Trump(int(data.get("trump", 0)))
        trump_rank = int(data.get("trumpRank", 2))
        order = Order(14 if trump_rank == 1 else trump_rank)
        order.reset(Suit(data.get("trumpSuit", str(Suit.JOKER))))
        game._Game__order = order
        game._tricks = [
            Trick.from_dict(t, order) for t in data.get("tricks", [])
        ]
        game._Game__ready_pids = set(int(p) for p in data.get("readyPids", []))
        game._called_cards = list(data.get("calledCards", []))
        game.phase = GamePhase(int(data.get("phase", 0)))
        game.next_pid = int(data.get("nextPid", -1))
        return game
