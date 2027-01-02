import { motion, PanInfo } from "framer-motion";
import { FC, useRef, useState } from "react";
import { CardState, TrumpState } from "../abstractions/states";
import { CardBackStyle, CardSizeMode, Language } from "../utils/uiOptions";
import { PlayingCard } from "./PlayingCard";

interface ResponsiveHandProps {
  cards: CardState[];
  trump: TrumpState;
  viewportWidth: number;
  viewportHeight: number;
  onPick: (card: CardState) => void;
  onQuickPlay?: (card: CardState) => void;
  onDropPlay?: (card: CardState) => void;
  onDragActiveChange?: (active: boolean) => void;
  canDragPlay?: boolean;
  quickDoubleTap?: boolean;
  kbFocusedCardId?: number | null;
  animationDuration?: number;
  highContrast?: boolean;
  fanOut?: boolean;
  dockZoom?: boolean;
  trumpBadgeChar?: string;
  backStyle?: CardBackStyle;
  cardSize?: CardSizeMode;
  lang?: Language;
}

export const ResponsiveHand: FC<ResponsiveHandProps> = ({
  cards,
  trump,
  viewportWidth,
  viewportHeight,
  onPick,
  onQuickPlay,
  onDropPlay,
  onDragActiveChange,
  canDragPlay = false,
  quickDoubleTap = true,
  kbFocusedCardId = null,
  animationDuration = 0.16,
  highContrast = true,
  fanOut = true,
  dockZoom = true,
  trumpBadgeChar = "★",
  backStyle = "red",
  cardSize = "large",
  lang = "en",
}) => {
  const [hoveredKey, setHoveredKey] = useState<{ row: number; idx: number } | null>(null);
  const didDragRef = useRef(false);
  const lastTapRef = useRef<{ id: number; time: number } | null>(null);

  const sorted = [...cards].sort((a, b) => trump.orderOf(a) - trump.orderOf(b));
  const isMobile = viewportWidth < 768;

  // Choose row count so EVERY card stays large, readable, and 100% within viewportWidth (zero scrollbars!)
  let rowCount = 1;
  if (isMobile) {
    if (sorted.length > 26) rowCount = 3;
    else if (sorted.length > 9) rowCount = 2;
  } else {
    if (sorted.length > 26 || (viewportWidth < 1024 && sorted.length > 18)) {
      rowCount = 2;
    }
  }

  // Split cards evenly across rows
  const rows: CardState[][] = [];
  if (rowCount === 1) {
    rows.push(sorted);
  } else {
    const perRow = Math.ceil(sorted.length / rowCount);
    for (let r = 0; r < rowCount; r++) {
      const slice = sorted.slice(r * perRow, (r + 1) * perRow);
      if (slice.length > 0) rows.push(slice);
    }
  }

  // Size cards generously while guaranteeing vertical & horizontal fit on ALL phone & desktop screens
  let cardWidth: number;
  let cardHeight: number;
  if (isMobile) {
    const widthTarget = Math.min(98, Math.max(78, Math.floor(viewportWidth * 0.235)));
    // Reserve height for HUD + opponents + center trick + self bar + action bar
    const maxHandHeight = Math.max(150, Math.floor(viewportHeight * (rowCount === 3 ? 0.34 : 0.31)));
    // Total stacked height for N rows with ~50% vertical overlap = cardHeight * (1 + 0.48 * (rows - 1))
    const maxCardH = Math.floor(maxHandHeight / (1 + 0.48 * (rows.length - 1)));
    cardHeight = Math.min(Math.round(widthTarget * 1.4), Math.max(98, maxCardH));
    cardWidth = Math.round(cardHeight / 1.4);
  } else {
    const sizeScale = cardSize === "xlarge" ? 1.15 : cardSize === "normal" ? 0.88 : 1.0;
    const maxW = Math.round(162 * sizeScale);
    cardWidth = Math.min(maxW, Math.max(96, Math.floor(viewportWidth * 0.098 * sizeScale)));
    const baseHeightRatio =
      rows.length > 1
        ? 0.175
        : viewportHeight < 700
          ? 0.205
          : viewportHeight >= 900
            ? 0.255
            : 0.235;
    const maxCardH = Math.floor(viewportHeight * Math.min(0.29, baseHeightRatio * sizeScale));
    cardHeight = Math.min(Math.round(cardWidth * 1.4), Math.max(110, maxCardH));
    cardWidth = Math.round(cardHeight / 1.4);
  }

  const rowVerticalOverlap = Math.round(cardHeight * 0.52);

  const handleDragStart = () => {
    didDragRef.current = true;
    onDragActiveChange?.(true);
  };

  const handleDragEnd = (card: CardState, info: PanInfo) => {
    onDragActiveChange?.(false);
    if (canDragPlay && info.offset.y < -65) {
      onDropPlay?.(card);
    }
    window.setTimeout(() => {
      didDragRef.current = false;
    }, 60);
  };

  const renderRow = (row: CardState[], rowIndex: number) => {
    const horizontalPadding = isMobile ? 14 : 28;
    const maxRowWidth = Math.max(240, viewportWidth - horizontalPadding);
    const maxStep = isMobile ? Math.round(cardWidth * 0.52) : Math.round(cardWidth * 0.58);
    const fitStep =
      row.length > 1
        ? Math.floor((maxRowWidth - cardWidth) / (row.length - 1))
        : maxStep;
    // Clamp step strictly to fitStep so cards NEVER overflow horizontally or create scrollbars
    const step = Math.max(16, Math.min(maxStep, fitStep));
    const overlap = Math.max(0, cardWidth - step);
    const center = (row.length - 1) / 2;

    return (
      <div
        className="sj-hand-row"
        key={rowIndex}
        style={{ marginTop: rowIndex === 0 ? 0 : -rowVerticalOverlap }}
        onMouseLeave={() => setHoveredKey(null)}
      >
        {row.map((card, i) => {
          const picked = card.next.picked;
          const focus = card.next.focus;
          const isTrumpCard = trump.isTrump(card);

          // Arc fanout only on single-row desktop (keeps mobile 2-row crystal crisp and flush)
          const normalized = center > 0 ? (i - center) / Math.max(center, 1) : 0;
          const applyFan = fanOut && !isMobile && rows.length === 1;
          const rotateDeg = applyFan ? normalized * 7 : 0;
          const arcDropY = applyFan ? Math.round(normalized * normalized * 12) : 0;

          // macOS Dock-style magnification on hover (desktop pointer)
          let dockScale = 1;
          let dockLift = 0;
          if (dockZoom && !isMobile && hoveredKey && hoveredKey.row === rowIndex) {
            const dist = Math.abs(hoveredKey.idx - i);
            if (dist === 0) {
              dockScale = 1.15;
              dockLift = -20;
            } else if (dist === 1) {
              dockScale = 1.07;
              dockLift = -10;
            } else if (dist === 2) {
              dockScale = 1.02;
              dockLift = -3;
            }
          }

          const isKbFocused = kbFocusedCardId === card.id;
          const targetY = (picked ? (isMobile ? -16 : -20) : isKbFocused ? -10 : 0) + arcDropY + dockLift;
          const targetScale = Math.max(picked ? 1.03 : isKbFocused ? 1.05 : 1, dockScale);
          const isHovered = (hoveredKey?.row === rowIndex && hoveredKey?.idx === i) || isKbFocused;

          return (
            <motion.button
              type="button"
              key={card.id}
              data-testid={`hand-card-${card.id}`}
              aria-label={card.card().toString()}
              aria-pressed={picked}
              className={`sj-card-btn ${isTrumpCard ? "sj-card-trump" : ""} ${picked ? "sj-card-picked" : ""} ${focus ? "sj-card-focus" : ""} ${isKbFocused ? "sj-card-kb-focus" : ""}`}
              style={{
                marginLeft: i === 0 ? 0 : -overlap,
                zIndex: rowIndex * 40 + i + (isHovered ? 60 : 0),
                transformOrigin: "bottom center",
              }}
              drag={canDragPlay ? "y" : false}
              dragConstraints={{ top: -160, bottom: 8 }}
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
                stiffness: 400,
                damping: 28,
                duration: animationDuration === 0 ? 0 : undefined,
              }}
              onClick={() => {
                if (didDragRef.current) return;
                const now = Date.now();
                if (
                  quickDoubleTap &&
                  onQuickPlay &&
                  lastTapRef.current &&
                  lastTapRef.current.id === card.id &&
                  now - lastTapRef.current.time <= 340
                ) {
                  lastTapRef.current = null;
                  onQuickPlay(card);
                  return;
                }
                lastTapRef.current = { id: card.id, time: now };
                onPick(card);
              }}
            >
              <PlayingCard
                suit={card.suit}
                rank={card.rank}
                width={cardWidth}
                height={cardHeight}
                isTrump={isTrumpCard}
                trumpBadgeChar={trumpBadgeChar}
                fourColor={highContrast}
                backStyle={backStyle}
                lang={lang}
                className="sj-card-img"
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
