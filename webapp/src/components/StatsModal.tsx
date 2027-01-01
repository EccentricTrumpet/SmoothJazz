import { FC, useState } from "react";
import {
  formatWinRate,
  loadMatchStats,
  MatchStatsStore,
  OpponentMode,
  resetMatchStats,
} from "../utils/matchStats";
import { useUIOptions } from "../utils/UIOptionsContext";

interface StatsModalProps {
  onClose: () => void;
}

function rankText(level: number): string {
  if (level === 1 || level === 14) return "A";
  if (level === 11) return "J";
  if (level === 12) return "Q";
  if (level === 13) return "K";
  return String(level);
}

export const StatsModal: FC<StatsModalProps> = ({ onClose }) => {
  const { tr } = useUIOptions();
  const [stats, setStats] = useState<MatchStatsStore>(() => loadMatchStats());

  const modeLabels: Record<OpponentMode, string> = {
    easy: tr("aiEasyShort"),
    medium: tr("aiMediumShort"),
    hard: tr("aiHardShort"),
    multiplayer: tr("modeMultiplayer"),
  };

  const handleReset = () => {
    setStats(resetMatchStats());
  };

  return (
    <div className="sj-modal-backdrop" onClick={onClose}>
      <div className="sj-modal" onClick={(e) => e.stopPropagation()} data-testid="stats-modal">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>📊 {tr("statsTitle")}</h3>
          <button type="button" className="sj-icon-btn" onClick={onClose}>✕</button>
        </div>

        {/* Summary Grid */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8, marginBottom: 14 }}>
          <div style={{ padding: "8px 10px", borderRadius: 10, background: "rgba(255,255,255,0.08)" }}>
            <div style={{ fontSize: "0.75rem", opacity: 0.78 }}>{tr("totalRounds")}</div>
            <div style={{ fontSize: "1.2rem", fontWeight: 800 }}>{stats.totalRounds}</div>
          </div>
          <div style={{ padding: "8px 10px", borderRadius: 10, background: "rgba(255,255,255,0.08)" }}>
            <div style={{ fontSize: "0.75rem", opacity: 0.78 }}>{tr("winRate")}</div>
            <div style={{ fontSize: "1.2rem", fontWeight: 800 }}>{formatWinRate(stats.wins, stats.totalRounds)}</div>
          </div>
          <div style={{ padding: "8px 10px", borderRadius: 10, background: "rgba(255,255,255,0.08)" }}>
            <div style={{ fontSize: "0.75rem", opacity: 0.78 }}>{tr("bestStreak")}</div>
            <div style={{ fontSize: "1.2rem", fontWeight: 800 }}>{stats.bestStreak}</div>
          </div>
          <div style={{ padding: "8px 10px", borderRadius: 10, background: "rgba(255,255,255,0.08)" }}>
            <div style={{ fontSize: "0.75rem", opacity: 0.78 }}>{tr("kittyCaptures")}</div>
            <div style={{ fontSize: "1.2rem", fontWeight: 800 }}>{stats.totalKittyCaptures}</div>
          </div>
        </div>

        {/* Win Rate by AI Difficulty / Mode */}
        <h4 style={{ margin: "0 0 6px", fontSize: "0.9rem" }}>{tr("byDifficulty")}</h4>
        <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 14, fontSize: "0.85rem" }}>
          {(["easy", "medium", "hard", "multiplayer"] as OpponentMode[]).map((mode) => {
            const b = stats.byMode[mode];
            return (
              <div
                key={mode}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "4px 8px",
                  borderRadius: 8,
                  background: "rgba(255,255,255,0.05)",
                }}
              >
                <span>{modeLabels[mode]}</span>
                <span>
                  {b.wins}/{b.games} ({formatWinRate(b.wins, b.games)})
                </span>
              </div>
            );
          })}
        </div>

        {/* Recent Round History */}
        <h4 style={{ margin: "0 0 6px", fontSize: "0.9rem" }}>{tr("recentRounds")}</h4>
        {stats.history.length === 0 ? (
          <p style={{ fontSize: "0.85rem", opacity: 0.78, margin: "0 0 14px" }}>{tr("noRoundsYet")}</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 14, fontSize: "0.82rem" }}>
            {stats.history.map((item) => (
              <div
                key={item.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 6,
                  padding: "6px 8px",
                  borderRadius: 8,
                  background: "rgba(255,255,255,0.06)",
                  borderLeft: `3px solid ${item.won ? "#2bb673" : "#e05a5a"}`,
                }}
              >
                <div>
                  <strong>{item.won ? tr("wonBadge") : tr("lostBadge")}</strong>{" "}
                  <span>· {item.role === "defender" ? `🛡️${tr("defenderShort")}` : `🗡️${tr("attackerShort")}`}</span>{" "}
                  <span style={{ opacity: 0.85 }}>· {item.trumpLabel}</span>{" "}
                  <span style={{ opacity: 0.75 }}>({modeLabels[item.mode]})</span>
                </div>
                <div style={{ whiteSpace: "nowrap", textAlign: "right" }}>
                  <span>{item.score}/{item.goal}</span>
                  {item.kittyBonus > 0 && <span> (+{item.kittyBonus})</span>}
                  <span style={{ opacity: 0.8 }}>
                    {" "}· {tr("lv")}{rankText(item.levelBefore)}→{rankText(item.levelAfter)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
          <button
            type="button"
            className="sj-action-btn secondary"
            data-testid="reset-stats-btn"
            onClick={handleReset}
            disabled={stats.totalRounds === 0}
          >
            {tr("resetStats")}
          </button>
          <button type="button" className="sj-action-btn" onClick={onClose}>
            {tr("done")}
          </button>
        </div>
      </div>
    </div>
  );
};
