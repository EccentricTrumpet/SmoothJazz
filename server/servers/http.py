import os
import time

from core.metrics import metrics
from flask import Flask, abort, g, request
from flask.views import MethodView
from flask_cors import CORS
from services.match import MatchService


class PrefixMiddleware:
    """Allow hosting under a subpath (e.g. /smoothjazz) while also working at /."""

    def __init__(self, app, prefix: str) -> None:
        self.app = app
        self.prefix = prefix.rstrip("/")

    def __call__(self, environ, start_response):
        path = environ.get("PATH_INFO", "")
        if self.prefix and (path == self.prefix or path.startswith(self.prefix + "/")):
            environ["PATH_INFO"] = path[len(self.prefix) :] or "/"
            environ["SCRIPT_NAME"] = self.prefix
        return self.app(environ, start_response)


class MatchPost(MethodView):
    init_every_request = False

    def __init__(self, match_service: MatchService) -> None:
        self.__match_service = match_service

    def post(self):
        return self.__match_service.create(request.json).json()


class MatchGet(MethodView):
    init_every_request = False

    def __init__(self, match_service: MatchService) -> None:
        self.__match_service = match_service

    def get(self, id: int):
        if (response := self.__match_service.get(id)) is None:
            abort(404)
        else:
            return (
                response.json(),
                200,
                {
                    "Cache-Control": "no-cache, no-store, must-revalidate",
                    "Pragma": "no-cache",
                    "Expires": "0",
                    "Cache-Control": "public, max-age=0",
                },
            )


class MatchList(MethodView):
    init_every_request = False

    def __init__(self, match_service: MatchService) -> None:
        self.__match_service = match_service

    def get(self):
        return (
            {"matches": self.__match_service.list_matches()},
            200,
            {"Cache-Control": "no-cache, no-store, must-revalidate"},
        )


def init_http(service: MatchService, static_path: str) -> Flask:
    app = Flask(__name__, static_url_path="", static_folder=static_path)
    CORS(app, resources={r"/*": {"origins": "*"}})

    @app.before_request
    def _metrics_start() -> None:
        g._req_start = time.perf_counter()

    @app.after_request
    def _metrics_end(response):
        start = getattr(g, "_req_start", None)
        if start is not None:
            elapsed_ms = (time.perf_counter() - start) * 1000.0
            rule = request.url_rule.rule if request.url_rule else "static"
            metrics.record(
                f"http.{request.method}.{rule}",
                elapsed_ms,
                error=response.status_code >= 500,
            )
        return response

    # Match APIs
    app.add_url_rule("/match", view_func=MatchPost.as_view("matchPost", service))
    app.add_url_rule("/matches", view_func=MatchList.as_view("matchList", service))
    app.add_url_rule("/match/<int:id>", view_func=MatchGet.as_view("matchGet", service))

    # Observability & profiling endpoints (#170)
    @app.route("/health")
    def health():
        return {"status": "ok", "matches": len(service.list_matches())}, 200

    @app.route("/metrics")
    def get_metrics():
        snap = metrics.snapshot({"activeMatches": len(service.list_matches())})
        if request.args.get("profile") == "1":
            snap["profile"] = metrics.profile_report()
        return snap, 200

    # Redirect all other routes to index.html (React app)
    app.register_error_handler(404, lambda e: app.send_static_file("index.html"))

    base_path = os.environ.get("SMOOTHJAZZ_BASE_PATH", "/smoothjazz")
    if base_path:
        app.wsgi_app = PrefixMiddleware(app.wsgi_app, base_path)

    return app
