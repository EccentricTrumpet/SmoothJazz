from abstractions import (
    CallPartnerEvent,
    CardsEvent,
    JoinEvent,
    PlayerError,
    PlayerEvent,
    Response,
    Room,
)
from core import LEVELS
from core.game import Game
from core.players import Players
from core.updates import MatchPhase, MatchUpdate, PlayerUpdate, SyncUpdate


class MatchSettings:
    def __init__(self, json: dict) -> None:
        seats = int(json.get("seats", 4))
        self.seats = max(4, min(8, seats))
        self.debug = bool(json.get("debug", False))
        self.logs = bool(json.get("logs", False))
        self.auto_deal = bool(json.get("autoDeal", True))
        self.chao_di = bool(json.get("chaoDi", False))
        self.no_trump_crossing = bool(json.get("noTrumpCrossing", True))
        self.points_threshold = int(json.get("pointsThreshold", 20))
        self.min_points = int(json.get("minPoints", 0))
        multiplier = str(json.get("kittyMultiplier", "exponential"))
        self.kitty_multiplier = (
            multiplier if multiplier in ("exponential", "linear") else "exponential"
        )
        # Odd player counts require fluid partnerships; optional for even counts
        self.fluid_partnerships = (
            True if self.seats % 2 == 1 else bool(json.get("fluidPartnerships", False))
        )
        self.turn_timeout = max(0, int(json.get("turnTimeout", 0)))
        self.ai_count = max(0, min(self.seats - 1, int(json.get("aiCount", 0))))
        raw_diff = str(json.get("aiDifficulty", "medium")).lower()
        self.ai_difficulty = (
            raw_diff if raw_diff in ("easy", "medium", "hard") else "medium"
        )
        raw_cc = json.get("cardCounting") or {}
        self.card_counting = {
            "voidSuits": bool(raw_cc.get("voidSuits", False)),
            "pairs": bool(raw_cc.get("pairs", False)),
            "cardHolders": bool(raw_cc.get("cardHolders", False)),
            "possibleHands": bool(raw_cc.get("possibleHands", False)),
        }

    def json(self) -> dict:
        return {
            "seats": self.seats,
            "debug": self.debug,
            "logs": self.logs,
            "autoDeal": self.auto_deal,
            "chaoDi": self.chao_di,
            "noTrumpCrossing": self.no_trump_crossing,
            "pointsThreshold": self.points_threshold,
            "minPoints": self.min_points,
            "kittyMultiplier": self.kitty_multiplier,
            "fluidPartnerships": self.fluid_partnerships,
            "turnTimeout": self.turn_timeout,
            "aiCount": self.ai_count,
            "aiDifficulty": self.ai_difficulty,
            "cardCounting": self.card_counting,
        }


class MatchResponse(Response):
    def __init__(self, id: int, settings, players: Players) -> None:
        self.__id = id
        self.__settings = settings
        self.__players = players

    def json(self) -> dict:
        return {
            "id": self.__id,
            "settings": self.__settings.json(),
            "players": self.__players.json(),
        }


class Match:
    def __init__(self, id: int, settings: MatchSettings) -> None:
        # Inputs
        self.__id = id
        self.__settings = settings

        # Private
        self.__phase = MatchPhase.CREATED
        self.__games: list[Game] = []

        # Public
        self.players = Players()

    def __add_player(self, name: str, sid: str, room: Room, is_ai: bool = False) -> None:
        room.public("join", PlayerUpdate(self.players.add(name, sid, is_ai=is_ai)))

    def __ensure_cards(self, event: CardsEvent) -> None:
        if not self.players[event.pid].has_cards(event.cards):
            raise PlayerError("Invalid cards", "You don't have those cards.")

    def __ensure_active(self) -> None:
        if self.__phase == MatchPhase.PAUSED:
            raise PlayerError("Match paused", "Resume the match to continue playing.")

    def response(self) -> MatchResponse:
        return MatchResponse(self.__id, self.__settings, self.players)

    def join(self, event: JoinEvent, room: Room) -> None:
        # Handle rejoining an already started or paused match
        if self.__phase in (MatchPhase.STARTED, MatchPhase.PAUSED):
            existing = next(
                (p for p in self.players.all() if p.name == event.player_name), None
            )
            if existing is None:
                room.reply(
                    "error",
                    PlayerError("Match in progress", "This match has already started."),
                )
                return
            existing.sid = event.sid
            existing.connected = True
            if self.__settings.debug:
                for p in self.players.all():
                    p.sid = event.sid
                    p.connected = True
            if self.__phase == MatchPhase.PAUSED and all(
                p.connected for p in self.players.all()
            ):
                self.__phase = MatchPhase.STARTED
                room.public("match", MatchUpdate(self.__phase))
            if self.__games:
                sync_payload = self.__games[-1].sync_state(
                    existing.pid, debug=self.__settings.debug
                )
                sync_payload["matchPhase"] = int(self.__phase)
                room.reply("sync", SyncUpdate(sync_payload))
            return

        if self.__phase == MatchPhase.ENDED:
            return

        self.__add_player(event.player_name, event.sid, room)

        # Add mock players for debug mode
        if self.__settings.debug and len(self.players) == 1:
            for i in range(len(self.players), self.__settings.seats):
                self.__add_player(f"Mock{i}", event.sid, room)
        # Add configured AI players once creator joins
        elif self.__settings.ai_count > 0 and len(self.players) == 1:
            for i in range(1, self.__settings.ai_count + 1):
                if len(self.players) < self.__settings.seats:
                    self.__add_player(f"AaronAI {i}", "", room, is_ai=True)

        # Start the game if all players have joined
        self._maybe_start(room)

    def _maybe_start(self, room: Room) -> None:
        if len(self.players) == self.__settings.seats and self.__phase == MatchPhase.CREATED:
            # In the first game, the bidder is the kitty player
            new_game = Game(
                self.players,
                room,
                self.players.first().pid,
                True,
                options=self.__settings.json(),
            )
            self.__games.append(new_game)
            self.__phase = MatchPhase.STARTED
            room.public("match", MatchUpdate(self.__phase))

    def add_ai(self, room: Room, name: str | None = None) -> None:
        if self.__phase != MatchPhase.CREATED:
            raise PlayerError("Cannot add AI", "Match has already started.")
        if len(self.players) >= self.__settings.seats:
            raise PlayerError("Match full", "All seats are already filled.")
        ai_num = sum(1 for p in self.players.all() if p.is_ai) + 1
        self.__add_player(name or f"AaronAI {ai_num}", "", room, is_ai=True)
        self._maybe_start(room)

    def step_ai(self, room: Room) -> bool:
        if self.__phase != MatchPhase.STARTED or not self.__games:
            return False
        game = self.__games[-1]
        if game.step_ai(self.__id, room):
            if (next_pid := game.next_pid) != -1 and self.players[next_pid].level == LEVELS[-1]:
                self.__phase = MatchPhase.ENDED
                room.public("match", MatchUpdate(self.__phase))
            return True
        return False

    def pause(self, event: PlayerEvent, room: Room) -> None:
        if self.__phase != MatchPhase.STARTED:
            raise PlayerError("Cannot pause", "Match can only be paused while active.")
        self.__phase = MatchPhase.PAUSED
        room.public("match", MatchUpdate(self.__phase))

    def resume(self, event: PlayerEvent, room: Room) -> None:
        if self.__phase != MatchPhase.PAUSED:
            raise PlayerError("Cannot resume", "Match is not currently paused.")
        self.__phase = MatchPhase.STARTED
        room.public("match", MatchUpdate(self.__phase))
        if self.__games:
            self.__games[-1]._reset_timer(room)

    def tick_timer(self, room: Room, now: float | None = None) -> bool:
        if self.__phase != MatchPhase.STARTED or not self.__games:
            return False
        game = self.__games[-1]
        if game.apply_timeout(self.__id, room, now=now):
            if (next_pid := game.next_pid) != -1 and self.players[next_pid].level == LEVELS[-1]:
                self.__phase = MatchPhase.ENDED
                room.public("match", MatchUpdate(self.__phase))
            return True
        return False

    def handle_disconnect(self, sid: str, room: Room) -> bool:
        if not sid:
            return False
        affected = [p for p in self.players.all() if not p.is_ai and p.sid == sid]
        if not affected:
            return False
        for p in affected:
            p.connected = False
        if self.__phase == MatchPhase.STARTED:
            self.__phase = MatchPhase.PAUSED
            room.public("match", MatchUpdate(self.__phase))
            return True
        return False

    def leave(self, event: PlayerEvent, room: Room) -> None:
        # Only allow players to leave a match that hasn't started
        if self.__phase != MatchPhase.CREATED:
            raise PlayerError("Cannot leave", "You can't leave after starting a match.")

        if event.pid in self.players:
            room.public("leave", PlayerUpdate(self.players.remove(event.pid)))

    def draw(self, event: PlayerEvent, room: Room) -> None:
        self.__ensure_active()
        self.__games[-1].draw(event, room)

    def bid(self, event: CardsEvent, room: Room) -> None:
        self.__ensure_active()
        self.__ensure_cards(event)
        self.__games[-1].bid(event, room)

    def kitty(self, event: CardsEvent, room: Room) -> None:
        self.__ensure_active()
        self.__ensure_cards(event)
        self.__games[-1].kitty(event, room)

    def call_partner(self, event: CallPartnerEvent, room: Room) -> None:
        self.__ensure_active()
        self.__games[-1].call_partner(event, room)

    def play(self, event: CardsEvent, room: Room) -> None:
        self.__ensure_active()
        self.__ensure_cards(event)
        game = self.__games[-1]
        game.play(event, room)
        if (next := game.next_pid) != -1 and self.players[next].level == LEVELS[-1]:
            self.__phase = MatchPhase.ENDED
            room.public("match", MatchUpdate(self.__phase))

    def next(self, event: PlayerEvent, room: Room) -> None:
        self.__ensure_active()
        game = self.__games[-1]
        if self.__settings.debug or game.ready(event.pid):
            new_game = Game(
                self.players,
                room,
                game.next_pid,
                options=self.__settings.json(),
            )
            self.__games.append(new_game)

    @property
    def id(self) -> int:
        return self.__id

    @property
    def phase(self) -> MatchPhase:
        return self.__phase

    def to_dict(self) -> dict:
        return {
            "id": self.__id,
            "settings": self.__settings.json(),
            "phase": int(self.__phase),
            "players": [
                {
                    "pid": p.pid,
                    "name": p.name,
                    "level": p.level,
                    "defender": p.defender,
                    "isAi": p.is_ai,
                    "hand": [c.json() for c in p._hand],
                }
                for p in self.players.all()
            ],
            "games": [g.to_dict() for g in self.__games[-1:]],
        }

    @classmethod
    def from_dict(cls, data: dict) -> "Match":
        from abstractions import Card, Suit
        from core import Player

        match = cls(int(data["id"]), MatchSettings(data.get("settings", {})))
        match.__phase = MatchPhase(int(data.get("phase", 0)))
        restored_players: list[Player] = []
        for pdata in data.get("players", []):
            player = Player(
                int(pdata["pid"]),
                str(pdata["name"]),
                "",
                is_ai=bool(pdata.get("isAi", False)),
            )
            player.level = int(pdata.get("level", 2))
            player.defender = bool(pdata.get("defender", False))
            player._hand = [
                Card(int(c["id"]), Suit(c["suit"]), int(c["rank"]))
                for c in pdata.get("hand", [])
            ]
            restored_players.append(player)
        match.players = Players(restored_players)
        match.__games = [
            Game.from_dict(g, match.players) for g in data.get("games", [])
        ]
        return match
