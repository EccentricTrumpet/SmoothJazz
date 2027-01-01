import cProfile
import io
import os
import pstats
import threading
import time
from collections import deque
from contextlib import contextmanager
from typing import Any, Iterator


class OperationStats:
    def __init__(self, max_samples: int = 500) -> None:
        self.count = 0
        self.errors = 0
        self.total_ms = 0.0
        self.min_ms = float("inf")
        self.max_ms = 0.0
        self._samples: deque[float] = deque(maxlen=max_samples)

    def record(self, duration_ms: float, error: bool = False) -> None:
        self.count += 1
        if error:
            self.errors += 1
        self.total_ms += duration_ms
        if duration_ms < self.min_ms:
            self.min_ms = duration_ms
        if duration_ms > self.max_ms:
            self.max_ms = duration_ms
        self._samples.append(duration_ms)

    def summary(self) -> dict[str, Any]:
        samples = sorted(self._samples)
        p95 = samples[int(len(samples) * 0.95)] if samples else 0.0
        return {
            "count": self.count,
            "errors": self.errors,
            "avgMs": round(self.total_ms / self.count, 3) if self.count else 0.0,
            "minMs": round(self.min_ms, 3) if self.count else 0.0,
            "p95Ms": round(p95, 3),
            "maxMs": round(self.max_ms, 3),
        }


class MetricsRegistry:
    """Thread-safe instrumentation and optional cProfile profiler for SmoothJazz."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._started_at = time.time()
        self._ops: dict[str, OperationStats] = {}
        self._profiler: cProfile.Profile | None = None
        if os.environ.get("SMOOTHJAZZ_PROFILE") == "1":
            self.start_profiling()

    def record(self, name: str, duration_ms: float, error: bool = False) -> None:
        with self._lock:
            stats = self._ops.get(name)
            if stats is None:
                stats = OperationStats()
                self._ops[name] = stats
            stats.record(duration_ms, error=error)

    @contextmanager
    def measure(self, name: str) -> Iterator[None]:
        start = time.perf_counter()
        err = False
        try:
            yield
        except Exception:
            err = True
            raise
        finally:
            elapsed_ms = (time.perf_counter() - start) * 1000.0
            self.record(name, elapsed_ms, error=err)

    def start_profiling(self) -> None:
        with self._lock:
            if self._profiler is None:
                self._profiler = cProfile.Profile()
                self._profiler.enable()

    def profile_report(self, limit: int = 15) -> str | None:
        with self._lock:
            if self._profiler is None:
                return None
            self._profiler.disable()
            buf = io.StringIO()
            ps = pstats.Stats(self._profiler, stream=buf).sort_stats("cumulative")
            ps.print_stats(limit)
            self._profiler.enable()
            return buf.getvalue()

    def snapshot(self, extra: dict[str, Any] | None = None) -> dict[str, Any]:
        with self._lock:
            ops = {name: stat.summary() for name, stat in sorted(self._ops.items())}
        data: dict[str, Any] = {
            "uptimeSec": round(time.time() - self._started_at, 2),
            "profilingEnabled": self._profiler is not None,
            "operations": ops,
        }
        if extra:
            data.update(extra)
        return data

    def reset(self) -> None:
        with self._lock:
            self._ops.clear()


metrics = MetricsRegistry()
