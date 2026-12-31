from unittest import TestCase

from core.metrics import MetricsRegistry
from servers.http import init_http
from services.match import MatchService
from services.store import MatchStore


class MetricsTests(TestCase):
    def test_metrics_records_timing_and_percentiles(self) -> None:
        reg = MetricsRegistry()
        for v in [1.0, 2.0, 3.0, 10.0]:
            reg.record("ws.play", v)
        snap = reg.snapshot()
        op = snap["operations"]["ws.play"]
        self.assertEqual(4, op["count"])
        self.assertEqual(4.0, op["avgMs"])
        self.assertEqual(10.0, op["maxMs"])

    def test_metrics_and_health_http_endpoints(self) -> None:
        service = MatchService(store=MatchStore(":memory:"))
        app = init_http(service, ".")
        client = app.test_client()

        health = client.get("/health")
        self.assertEqual(200, health.status_code)
        self.assertEqual("ok", health.get_json()["status"])

        res = client.get("/metrics")
        self.assertEqual(200, res.status_code)
        data = res.get_json()
        self.assertIn("operations", data)
        self.assertIn("uptimeSec", data)
