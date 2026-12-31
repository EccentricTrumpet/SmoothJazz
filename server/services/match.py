import logging
from itertools import count
from typing import Callable, Iterator

from abstractions import (
    CallPartnerEvent,
    CardsEvent,
    Event,
    JoinEvent,
    PlayerError,
    PlayerEvent,
    Room,
)
from core.match import Match, MatchResponse, MatchSettings
from services.store import MatchStore


class MatchService:
    type EventCall[T: Event] = Callable[[T, Room], None]
    type Room_ = Room | None

    def __init__(self, store: MatchStore | None = None) -> None:
        self.__store = store if store is not None else MatchStore()
        self.__matches: dict[int, Match] = dict()
        next_id = 0

        for data in self.__store.load_all():
            try:
                match = Match.from_dict(data)
                self.__matches[match.id] = match
                next_id = max(next_id, match.id + 1)
            except Exception as exc:
                logging.warning("Skipping corrupt match snapshot: %s", exc)

        # Monotonically increasing ids
        self.__match_id: Iterator[int] = count(next_id)

    def _persist(self, match: Match) -> None:
        if self.__store is not None:
            self.__store.save(match.id, match.to_dict())

    def _try[T: Event](self, event: T, room: Room, call: EventCall[T]) -> Room_:
        try:
            call(event, room)
            if event.match_id in self.__matches:
                self._persist(self.__matches[event.match_id])
        except PlayerError as error:
            room.reply("error", error)
        return room

    def _call[T: Event](self, event: T, call: Callable[[Match], EventCall[T]]) -> Room_:
        if event.match_id not in self.__matches:
            return None

        match = self.__matches[event.match_id]
        if event.pid in match.players:
            return self._try(event, Room(event), call(match))

    def create(self, json: dict) -> MatchResponse:
        match_id = next(self.__match_id)
        new_match = Match(match_id, MatchSettings(json))
        self.__matches[match_id] = new_match
        self._persist(new_match)
        return new_match.response()

    def get(self, match_id: int) -> MatchResponse | None:
        if match_id in self.__matches:
            return self.__matches[match_id].response()

    def list_matches(self) -> list[dict]:
        return [
            {
                **match.response().json(),
                "phase": int(match.phase),
            }
            for match in self.__matches.values()
        ]

    def join(self, event: JoinEvent) -> Room_:
        if event.match_id in self.__matches:
            return self._try(event, Room(event), self.__matches[event.match_id].join)

    def leave(self, event: PlayerEvent) -> Room_:
        return self._call(event, lambda match: match.leave)

    def draw(self, event: PlayerEvent) -> Room_:
        return self._call(event, lambda match: match.draw)

    def bid(self, event: CardsEvent) -> Room_:
        return self._call(event, lambda match: match.bid)

    def kitty(self, event: CardsEvent) -> Room_:
        return self._call(event, lambda match: match.kitty)

    def call_partner(self, event: CallPartnerEvent) -> Room_:
        return self._call(event, lambda match: match.call_partner)

    def play(self, event: CardsEvent) -> Room_:
        return self._call(event, lambda match: match.play)

    def next(self, event: PlayerEvent) -> Room_:
        return self._call(event, lambda match: match.next)

    def pause(self, event: PlayerEvent) -> Room_:
        return self._call(event, lambda match: match.pause)

    def resume(self, event: PlayerEvent) -> Room_:
        return self._call(event, lambda match: match.resume)

    def disconnect(self, sid: str) -> list[Room]:
        rooms: list[Room] = []
        for match_id, match in self.__matches.items():
            room = Room(Event(sid, {"matchId": match_id}))
            if match.handle_disconnect(sid, room):
                self._persist(match)
                rooms.append(room)
        return rooms

    def tick_timers(self, now: float | None = None) -> list[Room]:
        rooms: list[Room] = []
        for match_id, match in list(self.__matches.items()):
            room = Room(Event("", {"matchId": match_id}))
            if match.tick_timer(room, now=now):
                self._persist(match)
                rooms.append(room)
        return rooms

    def add_ai(self, event: Event, name: str | None = None) -> Room_:
        if event.match_id not in self.__matches:
            return None
        match = self.__matches[event.match_id]
        room = Room(event)
        try:
            match.add_ai(room, name=name)
            self._persist(match)
        except PlayerError as error:
            room.reply("error", error)
        return room

    def step_ai_all(self) -> list[Room]:
        rooms: list[Room] = []
        for match_id, match in list(self.__matches.items()):
            room = Room(Event("", {"matchId": match_id}))
            if match.step_ai(room):
                self._persist(match)
                rooms.append(room)
        return rooms
