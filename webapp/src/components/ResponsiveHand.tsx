import { motion } from "framer-motion";
import { FC } from "react";
import { CardState, TrumpState } from "../abstractions/states";

interface ResponsiveHandProps {
  cards: CardState[];
  trump: TrumpState;
  viewportWidth: number;
  onPick: (card: CardState) => void;
  animationDuration?: number;
  cardBack?: string;
  highContrast?: boolean;
}

export const ResponsiveHand: FC<ResponsiveHandProps> = ({
  cards,
  trump,
  viewportWidth,
  onPick,
  animationDuration = 0.16,
  highContrast = false,
}) => {
  const sorted = [...cards].sort((a, b) => trump.orderOf(a) - trump.orderOf(b));
  const isMobile = viewportWidth < 768;

  // Large, crisp, thumb-friendly cards on mobile (~98-112px wide on 390px+ screens)
  const cardWidth = isMobile
    ? Math.min(112, Math.max(92, Math.floor(viewportWidth * 0.255)))
    : Math.min(126, Math.max(106, Math.floor(viewportWidth * 0.088)));
  const cardHeight = Math.round(cardWidth * 1.4);

  // Split into 2 comfortable rows on mobile when holding > 9 cards
  const useTwoRows = (isMobile && sorted.length > 9) || (!isMobile && viewportWidth < 1100 && sorted.length > 18);
  const splitIdx = useTwoRows ? Math.ceil(sorted.length / 2) : sorted.length;
  const rows = useTwoRows ? [sorted.slice(0, splitIdx), sorted.slice(splitIdx)] : [sorted];

  const renderRow = (row: CardState[], rowIndex: number) => {
    const minStep = isMobile ? 32 : 34;
    const maxStep = isMobile ? 48 : 54;
    const fitStep =
      row.length > 1
        ? Math.floor((viewportWidth - cardWidth - 28) / (row.length - 1))
        : maxStep;
    const step = Math.max(minStep, Math.min(maxStep, fitStep));
    const overlap = Math.max(0, cardWidth - step);

    return (
      <div className="sj-hand-row" key={rowIndex}>
        {row.map((card, i) => {
          const picked = card.next.picked;
          const focus = card.next.focus;
          return (
            <motion.button
              type="button"
              key={card.id}
              data-testid={`hand-card-${card.id}`}
              aria-label={card.card().toString()}
              aria-pressed={picked}
              className={`sj-card-btn ${picked ? "sj-card-picked" : ""} ${focus ? "sj-card-focus" : ""}`}
              style={{
                marginLeft: i === 0 ? 0 : -overlap,
                zIndex: rowIndex * 40 + i + (picked ? 20 : 0),
              }}
              animate={{
                y: picked ? -22 : 0,
                scale: picked ? 1.04 : 1,
              }}
              whileHover={!isMobile ? { y: picked ? -26 : -14, scale: 1.06 } : undefined}
              transition={{ duration: animationDuration }}
              onClick={() => onPick(card)}
            >
              <img
                className="sj-card-img"
                style={{
                  width: cardWidth,
                  height: cardHeight,
                  filter: highContrast ? "contrast(1.18) saturate(1.15)" : undefined,
                }}
                src={require(`../assets/${card.png()}`)}
                alt={card.card().toString()}
              />
            </motion.button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="sj-hand-rows" data-testid="player-hand">
      {rows.map((row, idx) => renderRow(row, idx))}
    </div>
  );
};
