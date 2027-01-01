import { motion, PanInfo } from "framer-motion";
import { FC, useRef, useState } from "react";
import { CardState, TrumpState } from "../abstractions/states";

interface ResponsiveHandProps {
  cards: CardState[];
  trump: TrumpState;
  viewportWidth: number;
  onPick: (card: CardState) => void;
  onDropPlay?: (card: CardState) => void;
  onDragActiveChange?: (active: boolean) => void;
  canDragPlay?: boolean;
  animationDuration?: number;
  highContrast?: boolean;
  fanOut?: boolean;
  dockZoom?: boolean;
}

export const ResponsiveHand: FC<ResponsiveHandProps> = ({
  cards,
  trump,
  viewportWidth,
  onPick,
  onDropPlay,
  onDragActiveChange,
  canDragPlay = false,
  animationDuration = 0.16,
  highContrast = false,
  fanOut = true,
  dockZoom = true,
}) => {
  const [hoveredKey, setHoveredKey] = useState<{ row: number; idx: number } | null>(null);
  const didDragRef = useRef(false);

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

  const handleDragStart = () => {
    didDragRef.current = true;
    onDragActiveChange?.(true);
  };

  const handleDragEnd = (card: CardState, info: PanInfo) => {
    onDragActiveChange?.(false);
    if (canDragPlay && info.offset.y < -70) {
      onDropPlay?.(card);
    }
    window.setTimeout(() => {
      didDragRef.current = false;
    }, 60);
  };

  const renderRow = (row: CardState[], rowIndex: number) => {
    const minStep = isMobile ? 23 : 28;
    const maxStep = isMobile ? 44 : 52;
    const fitStep =
      row.length > 1
        ? Math.floor((viewportWidth - cardWidth - 20) / (row.length - 1))
        : maxStep;
    const step = Math.max(minStep, Math.min(maxStep, fitStep));
    const overlap = Math.max(0, cardWidth - step);
    const center = (row.length - 1) / 2;

    return (
      <div
        className="sj-hand-row"
        key={rowIndex}
        onMouseLeave={() => setHoveredKey(null)}
      >
        {row.map((card, i) => {
          const picked = card.next.picked;
          const focus = card.next.focus;

          // Arc fanout geometry (subtle on mobile so cards stay super readable, fuller on desktop)
          const normalized = center > 0 ? (i - center) / Math.max(center, 1) : 0;
          const maxAngle = fanOut ? (isMobile ? 4 : 9) : 0;
          const rotateDeg = normalized * maxAngle;
          const arcDropY = fanOut ? Math.round(normalized * normalized * (isMobile ? 6 : 16)) : 0;

          // macOS Dock-style magnification on hover (desktop/pointer)
          let dockScale = 1;
          let dockLift = 0;
          if (dockZoom && !isMobile && hoveredKey && hoveredKey.row === rowIndex) {
            const dist = Math.abs(hoveredKey.idx - i);
            if (dist === 0) {
              dockScale = 1.18;
              dockLift = -24;
            } else if (dist === 1) {
              dockScale = 1.09;
              dockLift = -12;
            } else if (dist === 2) {
              dockScale = 1.03;
              dockLift = -4;
            }
          }

          const targetY = (picked ? -22 : 0) + arcDropY + dockLift;
          const targetScale = Math.max(picked ? 1.04 : 1, dockScale);
          const isHovered = hoveredKey?.row === rowIndex && hoveredKey?.idx === i;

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
                zIndex: rowIndex * 40 + i + (picked ? 20 : 0) + (isHovered ? 60 : 0),
                transformOrigin: "bottom center",
              }}
              drag={canDragPlay ? "y" : false}
              dragConstraints={{ top: -180, bottom: 10 }}
              dragSnapToOrigin
              dragElastic={0.2}
              onDragStart={handleDragStart}
              onDragEnd={(_, info) => handleDragEnd(card, info)}
              onMouseEnter={() => !isMobile && setHoveredKey({ row: rowIndex, idx: i })}
              animate={{
                y: targetY,
                scale: targetScale,
                rotate: isHovered || picked ? 0 : rotateDeg,
              }}
              transition={{
                type: animationDuration === 0 ? "tween" : "spring",
                stiffness: 380,
                damping: 26,
                duration: animationDuration === 0 ? 0 : undefined,
              }}
              onClick={() => {
                if (didDragRef.current) return;
                onPick(card);
              }}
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
