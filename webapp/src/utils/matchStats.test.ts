import {
  formatWinRate,
  loadMatchStats,
  recordRoundResult,
  resetMatchStats,
} from "./matchStats";

describe("matchStats", () => {
  beforeEach(() => {
    resetMatchStats();
  });

  test("tracks wins, streaks, difficulty breakdowns, and kitty captures", () => {
    recordRoundResult({
      matchId: 1,
      mode: "hard",
      role: "attacker",
      won: true,
      score: 95,
      goal: 80,
      kittyBonus: 20,
      trumpLabel: "♠2",
      levelBefore: 2,
      levelAfter: 3,
    });
    recordRoundResult({
      matchId: 2,
      mode: "hard",
      role: "defender",
      won: true,
      score: 35,
      goal: 80,
      kittyBonus: 0,
      trumpLabel: "♥3",
      levelBefore: 3,
      levelAfter: 5,
    });
    recordRoundResult({
      matchId: 3,
      mode: "easy",
      role: "defender",
      won: false,
      score: 85,
      goal: 80,
      kittyBonus: 10,
      trumpLabel: "♣2",
      levelBefore: 2,
      levelAfter: 2,
    });

    const stats = loadMatchStats();
    expect(stats.totalRounds).toBe(3);
    expect(stats.wins).toBe(2);
    expect(stats.currentStreak).toBe(0);
    expect(stats.bestStreak).toBe(2);
    expect(stats.totalKittyCaptures).toBe(1);
    expect(stats.byMode.hard).toEqual({ games: 2, wins: 2 });
    expect(stats.byMode.easy).toEqual({ games: 1, wins: 0 });
    expect(stats.history.length).toBe(3);
    expect(formatWinRate(2, 3)).toBe("67%");
    expect(formatWinRate(0, 0)).toBe("—");
  });

  test("caps history at 15 entries and resets cleanly", () => {
    for (let i = 0; i < 20; i++) {
      recordRoundResult({
        matchId: i,
        mode: "medium",
        role: "defender",
        won: i % 2 === 0,
        score: 40,
        goal: 80,
        kittyBonus: 0,
        trumpLabel: "♦2",
        levelBefore: 2,
        levelAfter: 3,
      });
    }
    expect(loadMatchStats().history.length).toBe(15);
    const cleared = resetMatchStats();
    expect(cleared.totalRounds).toBe(0);
    expect(cleared.history.length).toBe(0);
  });
});
