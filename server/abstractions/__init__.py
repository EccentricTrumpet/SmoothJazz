from abc import ABC, abstractmethod
from enum import StrEnum
from typing import Iterator, Self

type Cards = list[Card]


class Suit(StrEnum):
    SPADE = "S"
    HEART = "H"
    CLUB = "C"
    DIAMOND = "D"
    JOKER = "J"
    UNKNOWN = "U"


class Card:
    def __init__(self, id: int, suit: Suit, rank: int) -> None:
        self.id = id
        self.suit = suit
        self.rank = rank

    def __eq__(self, other: object) -> bool:
        return (
            isinstance(other, Card)
            and self.id == other.id
            and self.suit == other.suit
            and self.rank == other.rank
        )

    def __str__(self) -> str:
        return f"[ Card ({self.id}) - {self.suit} {self.rank} ]"

    @property
    def points(self) -> int:
        if self.rank == 5:
            return 5
        if self.rank == 10 or self.rank == 13:
            return 10
        return 0

    def json(self, secret=False) -> dict:
        if secret:
            return {"id": self.id, "suit": Suit.UNKNOWN, "rank": 0}
        return {"id": self.id, "suit": self.suit, "rank": self.rank}

    def matches(self, card: Self) -> bool:
        return self.suit == card.suit and self.rank == card.rank


# HTTP
class Response(ABC):
    @abstractmethod
    def json(self) -> dict: ...


# Socket
class Event:
    def __init__(self, sid: str, payload: dict) -> None:
        self.sid = sid
        self.match_id = int(payload["matchId"])


class JoinEvent(Event):
    def __init__(self, sid: str, payload: dict) -> None:
        super().__init__(sid, payload)
        self.player_name: str = payload["playerName"]


class PlayerEvent(Event):
    def __init__(self, sid: str, payload: dict) -> None:
        super().__init__(sid, payload)
        self.pid = int(payload["playerId"])


class CardsEvent(PlayerEvent):
    def __init__(self, sid: str, payload: dict) -> None:
        super().__init__(sid, payload)
        self.cards = [
            Card(int(card["id"]), Suit(card["suit"]), int(card["rank"]))
            for card in payload["cards"]
        ]


class CallPartnerEvent(PlayerEvent):
    def __init__(self, sid: str, payload: dict) -> None:
        super().__init__(sid, payload)
        self.called_cards: list[dict] = [
            {
                "suit": Suit(item["suit"]),
                "rank": int(item["rank"]),
                "occurrence": max(1, int(item.get("occurrence", 1))),
            }
            for item in payload.get("calledCards", [])
        ]


class Update(ABC):
    @abstractmethod
    def json(self, secret: bool = False) -> dict: ...


class SocketUpdate:
    def __init__(
        self,
        name: str,
        to: str | int,
        info: Update,
        cast=False,
        echo=True,
        skip_sid: str | None = None,
        secret_override: bool | None = None,
    ) -> None:
        self.name = name
        self.to = to
        self.info = info
        self.cast = cast
        self.echo = echo
        self.skip_sid = skip_sid
        self.secret_override = secret_override

    def json(self) -> dict:
        is_secret = (
            self.secret_override
            if self.secret_override is not None
            else (self.cast and not self.echo)
        )
        return self.info.json(is_secret)


class Room(ABC):
    def __init__(self, event: Event) -> None:
        self.__room_id = event.match_id
        self.__sid = event.sid
        self.__updates: list[SocketUpdate] = []

    def __iter__(self) -> Iterator[SocketUpdate]:
        for update in self.__updates:
            yield update

    @property
    def has_updates(self) -> bool:
        return len(self.__updates) > 0

    # Send a private update to the triggering player
    def reply(self, name: str, update: Update) -> None:
        self.__updates.append(SocketUpdate(name, self.__sid, update))

    # Send a private update to a specific player sid
    def send_to(self, name: str, sid: str, update: Update) -> None:
        if sid:
            self.__updates.append(SocketUpdate(name, sid, update))

    # Send a private update to a specific player and broadcast anonymized update to others
    def secret_to(self, name: str, sid: str, update: Update) -> None:
        if sid:
            self.__updates.append(
                SocketUpdate(name, sid, update, cast=False, echo=True, secret_override=False)
            )
            self.__updates.append(
                SocketUpdate(
                    name,
                    self.__room_id,
                    update,
                    cast=True,
                    echo=True,
                    skip_sid=sid,
                    secret_override=True,
                )
            )
        else:
            self.__updates.append(
                SocketUpdate(
                    name, self.__room_id, update, cast=True, echo=True, secret_override=True
                )
            )

    # Send a private update to the player and broadcast an anonymized update to the match
    def secret(self, name: str, update: Update) -> None:
        self.__updates.append(SocketUpdate(name, self.__sid, update))
        self.__updates.append(SocketUpdate(name, self.__room_id, update, True, False))

    # Broadcast a public update to the match
    def public(self, name: str, update: Update) -> None:
        self.__updates.append(SocketUpdate(name, self.__room_id, update, True))


class PlayerError(Update, Exception):
    def __init__(self, title: str, message: str, hint_cards: Cards = []) -> None:
        self._title = title
        self._message = message
        self._hint_cards = hint_cards

    def json(self, _=False) -> dict:
        return {
            "title": self._title,
            "message": self._message,
            "cards": [card.json() for card in self._hint_cards],
        }
