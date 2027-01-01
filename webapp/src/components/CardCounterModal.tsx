import { FC } from "react";
import { PlayerState } from "../abstractions/states";
import {
  CardCounterSummary,
  CardCountingOptions,
  EffectiveSuit,
} from "../utils/cardCounter";
import { useUIOptions } from "../utils/UIOptionsContext";

interface CardCounterModalProps {
  options: CardCountingOptions;
  summary: CardCounterSummary;
  players: PlayerState[];
  viewerPid: number;
  onClose: () => void;
}

const ALL_EFF_SUITS: EffectiveSuit[] = ["TRUMP", "S", "H", "C", "D"];

export const CardCounterModal: FC<CardCounterModalProps> = ({
  options,
  summary,
  players,
  viewerPid,
  onClose,
}) => {
  const { tr } = useUIOptions();
  const suitName: Record<EffectiveSuit, string> = {
    TRUMP: tr("suitTrump"),
    S: tr("suitSpades"),
    H: tr("suitHearts"),
    C: tr("suitClubs"),
    D: tr("suitDiamonds"),
  };

  const nameByPid = new Map(players.map((p) => [p.pid, p.name]));
  const opponents = players.filter((p) => p.pid !== viewerPid);

  return (
    <div className="sj-modal-backdrop" onClick={onClose}>
      <div className="sj-modal" onClick={(e) => e.stopPropagation()} data-testid="card-counter-modal">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>{tr("counterTitle")}</h3>
          <button type="button" className="sj-icon-btn" onClick={onClose}>✕</button>
        </div>

        {(options.voidSuits || options.pairs) && (
          <section style={{ marginBottom: 16 }}>
            <h4 style={{ marginBottom: 8 }}>{tr("playerSuitStatus")}</h4>
            {opponents.map((p) => {
              const voids = summary.voidSuitsByPlayer[p.pid] || [];
              const noPairs = summary.noPairsByPlayer[p.pid] || [];
              return (
                <div
                  key={p.pid}
                  style={{
                    padding: "8px 10px",
                    marginBottom: 6,
                    borderRadius: 10,
                    background: "rgba(255,255,255,0.06)",
                  }}
                >
                  <strong>{p.name}</strong> ({p.hand.length} {tr("cardsWord")})
                  {options.voidSuits && (
                    <div style={{ fontSize: "0.84rem" }}>
                      {tr("voidIn")}:{" "}
                      {voids.length > 0 ? voids.map((s) => suitName[s]).join(", ") : tr("noneDetected")}
                    </div>
                  )}
                  {options.pairs && (
                    <div style={{ fontSize: "0.84rem" }}>
                      {tr("noPairsIn")}:{" "}
                      {noPairs.length > 0 ? noPairs.map((s) => suitName[s]).join(", ") : tr("mayHoldPairs")}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        )}

        {options.cardHolders && (
          <section style={{ marginBottom: 16 }}>
            <h4 style={{ marginBottom: 8 }}>{tr("remainingUnplayed")}</h4>
            {ALL_EFF_SUITS.map((suit) => {
              const items = summary.remainingBySuit[suit];
              if (!items.length) return null;
              return (
                <div key={suit} style={{ marginBottom: 10 }}>
                  <div style={{ fontWeight: 700, fontSize: "0.86rem", marginBottom: 4 }}>
                    {suitName[suit]} ({items.reduce((acc, x) => acc + x.count, 0)} {tr("leftWord")})
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                    {items.slice(0, 14).map((item) => (
                      <span
                        key={item.key}
                        className="sj-pill"
                        title={item.possiblePids.map((id) => nameByPid.get(id)).join(", ") || tr("kitty")}
                      >
                        {item.label} ×{item.count}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {options.possibleHands && (
          <section>
            <h4 style={{ marginBottom: 8 }}>{tr("possibleByPlayer")}</h4>
            {opponents.map((p) => {
              const voids = new Set(summary.voidSuitsByPlayer[p.pid] || []);
              const suitsHeld = ALL_EFF_SUITS.filter((s) => !voids.has(s) && summary.remainingBySuit[s].length > 0);
              return (
                <div key={p.pid} style={{ fontSize: "0.84rem", marginBottom: 6 }}>
                  <strong>{p.name}:</strong>{" "}
                  {suitsHeld
                    .map((s) => `${suitName[s]} (${summary.remainingBySuit[s].slice(0, 4).map((x) => x.label).join(" ")})`)
                    .join(" · ") || tr("noneDetected")}
                </div>
              );
            })}
          </section>
        )}
      </div>
    </div>
  );
};
