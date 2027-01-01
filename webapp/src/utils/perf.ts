export interface PerfEntry {
  count: number;
  avgMs: number;
  maxMs: number;
}

class FrontendPerfMonitor {
  private stats = new Map<string, { count: number; totalMs: number; maxMs: number }>();

  measure<T>(label: string, fn: () => T): T {
    const start = typeof performance !== "undefined" ? performance.now() : Date.now();
    try {
      return fn();
    } finally {
      const end = typeof performance !== "undefined" ? performance.now() : Date.now();
      this.record(label, end - start);
    }
  }

  record(label: string, durationMs: number): void {
    const cur = this.stats.get(label) || { count: 0, totalMs: 0, maxMs: 0 };
    cur.count += 1;
    cur.totalMs += durationMs;
    if (durationMs > cur.maxMs) cur.maxMs = durationMs;
    this.stats.set(label, cur);
  }

  snapshot(): Record<string, PerfEntry> {
    const out: Record<string, PerfEntry> = {};
    this.stats.forEach((v, k) => {
      out[k] = {
        count: v.count,
        avgMs: Number((v.totalMs / v.count).toFixed(2)),
        maxMs: Number(v.maxMs.toFixed(2)),
      };
    });
    return out;
  }
}

export const perfMonitor = new FrontendPerfMonitor();

if (typeof window !== "undefined") {
  (window as any).__smoothJazzPerf = perfMonitor;
}
