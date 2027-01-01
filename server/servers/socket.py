import logging

from abstractions import (
    CallPartnerEvent,
    CardsEvent,
    Event,
    JoinEvent,
    PlayerEvent,
    Room,
)
from core.metrics import metrics
from flask import Flask, request
from flask_socketio import Namespace, SocketIO, emit, join_room
from services.match import MatchService


class MatchNamespace(Namespace):
    def __init__(self, namespace: str, service: MatchService) -> None:
        super(MatchNamespace, self).__init__(namespace)
        self.__service = service

    def __update(self, room: Room | None) -> None:
        for update in room or []:
            # Skip secret updates targeting AI players (empty sid) so SocketIO never broadcasts them to all rooms
            if update.to is None or update.to == "":
                continue
            kwargs = {
                "to": update.to,
                "include_self": update.echo,
            }
            if update.skip_sid is not None:
                kwargs["skip_sid"] = update.skip_sid
            emit(update.name, update.json(), **kwargs)

    def on_connect(self) -> None:
        """event listener when client connects to the server"""
        logging.info(f"Client {request.sid} has connected")

    def on_disconnect(self) -> None:
        """event listener when client disconnects to the server"""
        logging.info(f"Client {request.sid} has disconnected")
        for room in self.__service.disconnect(request.sid):
            self.__update(room)

    def on_join(self, payload) -> None:
        """event listener when client joins a match"""
        with metrics.measure("ws.join"):
            event = JoinEvent(request.sid, payload)
            join_room(event.match_id)
            self.__update(self.__service.join(event))

    def on_leave(self, payload) -> None:
        """event listener when client leaves a match"""
        with metrics.measure("ws.leave"):
            self.__update(self.__service.leave(PlayerEvent(request.sid, payload)))

    def on_draw(self, payload) -> None:
        """event listener when client draws a card"""
        with metrics.measure("ws.draw"):
            self.__update(self.__service.draw(PlayerEvent(request.sid, payload)))

    def on_bid(self, payload) -> None:
        """event listener when client bid trumps"""
        with metrics.measure("ws.bid"):
            self.__update(self.__service.bid(CardsEvent(request.sid, payload)))

    def on_kitty(self, payload) -> None:
        """event listener when client hides kitty"""
        with metrics.measure("ws.kitty"):
            self.__update(self.__service.kitty(CardsEvent(request.sid, payload)))

    def on_call_partner(self, payload) -> None:
        """event listener when kitty player calls a partner card (fluid partnerships)"""
        with metrics.measure("ws.call_partner"):
            self.__update(
                self.__service.call_partner(CallPartnerEvent(request.sid, payload))
            )

    def on_play(self, payload) -> None:
        """event listener when client plays a card"""
        with metrics.measure("ws.play"):
            self.__update(self.__service.play(CardsEvent(request.sid, payload)))

    def on_next(self, payload) -> None:
        """event listener when client is ready for the next game"""
        with metrics.measure("ws.next"):
            self.__update(self.__service.next(PlayerEvent(request.sid, payload)))

    def on_pause(self, payload) -> None:
        """event listener when client pauses a started match"""
        with metrics.measure("ws.pause"):
            self.__update(self.__service.pause(PlayerEvent(request.sid, payload)))

    def on_resume(self, payload) -> None:
        """event listener when client resumes a paused match"""
        with metrics.measure("ws.resume"):
            self.__update(self.__service.resume(PlayerEvent(request.sid, payload)))

    def on_add_ai(self, payload) -> None:
        """event listener to add an AaronAI bot player to the lobby"""
        with metrics.measure("ws.add_ai"):
            name = payload.get("name") if isinstance(payload, dict) else None
            self.__update(self.__service.add_ai(Event(request.sid, payload), name=name))


def _emit_room(socketio: SocketIO, namespace: str, room: Room | None) -> None:
    for update in room or []:
        # Skip secret updates targeting AI players (empty sid) so SocketIO never broadcasts them to all rooms
        if update.to is None or update.to == "":
            continue
        kwargs: dict = {
            "to": update.to,
            "namespace": namespace,
        }
        if update.skip_sid is not None:
            kwargs["skip_sid"] = update.skip_sid
        socketio.emit(update.name, update.json(), **kwargs)


def init_sockets(app: Flask, match_service: MatchService) -> SocketIO:
    socketio = SocketIO(app, cors_allowed_origins="*", logger=True)
    socketio.on_namespace(MatchNamespace("/match", match_service))

    def _background_loop() -> None:
        while True:
            socketio.sleep(0.5)
            try:
                for room in match_service.tick_timers():
                    _emit_room(socketio, "/match", room)
                for room in match_service.step_ai_all():
                    _emit_room(socketio, "/match", room)
            except Exception as exc:
                logging.error("Background loop error: %s", exc)

    socketio.start_background_task(_background_loop)
    return socketio
