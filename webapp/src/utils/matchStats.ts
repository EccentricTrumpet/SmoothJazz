export type OpponentMode = "easy" | "medium" | "hard" | "multiplayer";

export interface StatsBucket {
  games: number;
  wins: number;
}

export interface RoundHistoryEntry {
  id: string;
  timestamp: number;
  matchId: number;
  mode: OpponentMode;
  role: "defender" | "attacker";
  won: boolean;
  score: number;
  goal: number;
  kittyBonus: number;
  trumpLabel: string;
  levelBefore: number;
  levelAfter: number;
}

export interface MatchStatsStore {
  totalRounds: number;
  wins: number;
  currentStreak: number;
  bestStreak: number;
  totalKittyCaptures: number;
  byMode: Record<OpponentMode, StatsBucket>;
  history: RoundHistoryEntry[];
}

const STATS_STORAGE_KEY = "smoothjazz_match_stats_v1";
const MAX_HISTORY = 15;

export function emptyStats(): MatchStatsStore {
  return {
    totalRounds: 0,
    wins: 0,
    currentStreak: 0,
    bestStreak: 0,
    totalKittyCaptures: 0,
    byMode: {
      easy: { games: 0, wins: 0 },
      medium: { games: 0, wins: 0 },
      hard: { games: 0, wins: 0 },
      multiplayer: { games: 0, wins: 0 },
    },
    history: [],
  };
}

export function loadMatchStats(): MatchStatsStore {
  if (typeof window === "undefined") return emptyStats();
  try {
    const raw = window.localStorage.getItem(STATS_STORAGE_KEY);
    if (!raw) return emptyStats();
    const parsed = JSON.parse(raw);
    const base = emptyStats();
    return {
      ...base,
      ...parsed,
      byMode: {
        easy: { ...base.byMode.easy, ...(parsed?.byMode?.easy || {}) },
        medium: { ...base.byMode.medium, ...(parsed?.byMode?.medium || {}) },
        hard: { ...base.byMode.hard, ...(parsed?.byMode?.hard || {}) },
        multiplayer: { ...base.byMode.multiplayer, ...(parsed?.byMode?.multiplayer || {}) },
      },
      history: Array.isArray(parsed?.history) ? parsed.history.slice(0, MAX_HISTORY) : [],
    };
  } catch {
    return emptyStats();
  }
}

function saveMatchStats(stats: MatchStatsStore): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota errors
  }
}

export function recordRoundResult(
  input: Omit<RoundHistoryEntry, "id" | "timestamp">
): MatchStatsStore {
  const stats = loadMatchStats();
  const entry: RoundHistoryEntry = {
    ...input,
    id: `${input.matchId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
  };

  stats.totalRounds += 1;
  if (entry.won) {
    stats.wins += 1;
    stats.currentStreak += 1;
    stats.bestStreak = Math.max(stats.bestStreak, stats.currentStreak);
  } else {
    stats.currentStreak = 0;
  }

  if (entry.kittyBonus > 0 && entry.role === "attacker") {
    stats.totalKittyCaptures += 1;
  }

  const bucket = stats.byMode[entry.mode] || { games: 0, wins: 0 };
  bucket.games += 1;
  if (entry.won) bucket.wins += 1;
  stats.byMode[entry.mode] = bucket;

  stats.history = [entry, ...stats.history].slice(0, MAX_HISTORY);
  saveMatchStats(stats);
  return stats;
}

export function resetMatchStats(): MatchStatsStore {
  const fresh = emptyStats();
  saveMatchStats(fresh);
  return fresh;
}

export function formatWinRate(wins: number, games: number): string {
  if (games <= 0) return "—";
  return `${Math.round((wins / games) * 100)}%`;
}
