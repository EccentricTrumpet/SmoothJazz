import { FC } from "react";
import { Suit } from "../abstractions/enums";
import { CardBackStyle, Language } from "../utils/uiOptions";

export interface PlayingCardProps {
  suit: Suit;
  rank: number;
  width: number;
  height: number;
  faceDown?: boolean;
  isTrump?: boolean;
  trumpBadgeChar?: string;
  fourColor?: boolean;
  backStyle?: CardBackStyle;
  lang?: Language;
  className?: string;
  style?: React.CSSProperties;
}

function getRankText(rank: number): string {
  if (rank === 1 || rank === 14) return "A";
  if (rank === 11) return "J";
  if (rank === 12) return "Q";
  if (rank === 13) return "K";
  return String(rank);
}

function getSuitColor(suit: Suit, fourColor: boolean): string {
  switch (suit) {
    case Suit.Heart:
      return "#d92638";
    case Suit.Diamond:
      return fourColor ? "#1565d8" : "#d92638";
    case Suit.Club:
      return fourColor ? "#15803d" : "#14181f";
    case Suit.Spade:
    default:
      return "#14181f";
  }
}

function getSuitTint(suit: Suit, fourColor: boolean): string {
  switch (suit) {
    case Suit.Heart:
      return "#fef2f2";
    case Suit.Diamond:
      return fourColor ? "#eff6ff" : "#fef2f2";
    case Suit.Club:
      return fourColor ? "#f0fdf4" : "#f1f5f9";
    case Suit.Spade:
    default:
      return "#f1f5f9";
  }
}

const SuitSymbol: FC<{
  suit: Suit;
  cx: number;
  cy: number;
  size: number;
  color: string;
  inverted?: boolean;
}> = ({ suit, cx, cy, size, color, inverted = false }) => {
  const scale = size / 20;
  const transform = `translate(${cx} ${cy})${inverted ? " rotate(180)" : ""} scale(${scale})`;

  if (suit === Suit.Heart) {
    return (
      <g transform={transform} fill={color}>
        <path d="M 0 9.2 C -1 7.6 -9.4 2.4 -9.4 -3.4 C -9.4 -7.4 -6.2 -9.4 -3.1 -9.4 C -1.2 -9.4 -0.2 -8.1 0 -6.7 C 0.2 -8.1 1.2 -9.4 3.1 -9.4 C 6.2 -9.4 9.4 -7.4 9.4 -3.4 C 9.4 2.4 1 7.6 0 9.2 Z" />
      </g>
    );
  }
  if (suit === Suit.Diamond) {
    return (
      <g transform={transform} fill={color}>
        <path d="M 0 -9.8 L 8.2 0 L 0 9.8 L -8.2 0 Z" />
      </g>
    );
  }
  if (suit === Suit.Club) {
    return (
      <g transform={transform} fill={color}>
        <circle cx="0" cy="-4.5" r="4.4" />
        <circle cx="-4.9" cy="1.3" r="4.3" />
        <circle cx="4.9" cy="1.3" r="4.3" />
        <circle cx="0" cy="0.6" r="2.8" />
        <path d="M -1.1 2.2 L -3.3 9.6 L 3.3 9.6 L 1.1 2.2 Z" />
      </g>
    );
  }
  // Spade
  return (
    <g transform={transform} fill={color}>
      <path d="M 0 -9.8 C 1 -7.9 9.2 -1.9 9.2 3.1 C 9.2 6.5 6.4 8.1 3.9 8.1 C 2.2 8.1 1.1 7.2 0.7 6.2 L 2.9 9.6 L -2.9 9.6 L -0.7 6.2 C -1.1 7.2 -2.2 8.1 -3.9 8.1 C -6.4 8.1 -9.2 6.5 -9.2 3.1 C -9.2 -1.9 -1 -7.9 0 -9.8 Z" />
    </g>
  );
};

// Clean symmetric pip positions inside x: [47..73], y: [36..132] (clear of extra-jumbo corner indices)
const PIP_LAYOUTS: Record<number, { size: number; pts: [number, number, boolean?][] }> = {
  2: {
    size: 22,
    pts: [
      [60, 44, false],
      [60, 124, true],
    ],
  },
  3: {
    size: 20,
    pts: [
      [60, 40, false],
      [60, 84, false],
      [60, 128, true],
    ],
  },
  4: {
    size: 19,
    pts: [
      [48, 44, false],
      [72, 44, false],
      [48, 124, true],
      [72, 124, true],
    ],
  },
  5: {
    size: 18,
    pts: [
      [48, 42, false],
      [72, 42, false],
      [60, 84, false],
      [48, 126, true],
      [72, 126, true],
    ],
  },
  6: {
    size: 17,
    pts: [
      [48, 40, false],
      [72, 40, false],
      [48, 84, false],
      [72, 84, false],
      [48, 128, true],
      [72, 128, true],
    ],
  },
  7: {
    size: 16,
    pts: [
      [48, 40, false],
      [72, 40, false],
      [60, 62, false],
      [48, 84, false],
      [72, 84, false],
      [48, 128, true],
      [72, 128, true],
    ],
  },
  8: {
    size: 16,
    pts: [
      [48, 40, false],
      [72, 40, false],
      [60, 62, false],
      [48, 84, false],
      [72, 84, false],
      [60, 106, true],
      [48, 128, true],
      [72, 128, true],
    ],
  },
  9: {
    size: 15,
    pts: [
      [47, 38, false],
      [73, 38, false],
      [47, 68, false],
      [73, 68, false],
      [60, 84, false],
      [47, 100, true],
      [73, 100, true],
      [47, 130, true],
      [73, 130, true],
    ],
  },
  10: {
    size: 15,
    pts: [
      [47, 38, false],
      [73, 38, false],
      [60, 53, false],
      [47, 68, false],
      [73, 68, false],
      [47, 100, true],
      [73, 100, true],
      [60, 115, true],
      [47, 130, true],
      [73, 130, true],
    ],
  },
};

const BACK_PALETTE: Record<CardBackStyle, { main: string; deep: string; accent: string }> = {
  red: { main: "#b91c1c", deep: "#7f1d1d", accent: "#fcd34d" },
  blue: { main: "#1d4ed8", deep: "#1e3a8a", accent: "#93c5fd" },
  emerald: { main: "#047857", deep: "#064e3b", accent: "#6ee7b7" },
  gold: { main: "#b45309", deep: "#78350f", accent: "#fde68a" },
};

const FONT_STACK = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

export const PlayingCard: FC<PlayingCardProps> = ({
  suit,
  rank,
  width,
  height,
  faceDown = false,
  isTrump = false,
  trumpBadgeChar = "★",
  fourColor = true,
  backStyle = "red",
  lang = "en",
  className = "sj-card-img",
  style,
}) => {
  const showBack = faceDown || suit === Suit.Unknown;

  if (showBack) {
    const pal = BACK_PALETTE[backStyle] || BACK_PALETTE.red;
    return (
      <svg
        viewBox="0 0 120 168"
        width={width}
        height={height}
        className={className}
        style={style}
        role="img"
        aria-label="Card back"
      >
        <rect x="1" y="1" width="118" height="166" rx="10" fill="#ffffff" stroke="#1e293b" strokeWidth="1.5" />
        <rect x="7" y="7" width="106" height="154" rx="6" fill={pal.main} />
        <rect x="12" y="12" width="96" height="144" rx="4" fill="none" stroke={pal.accent} strokeWidth="1.5" strokeOpacity="0.85" />
        {/* Crisp geometric diamond lattice */}
        <g stroke={pal.deep} strokeWidth="1.4" strokeOpacity="0.55" fill="none">
          <path d="M 14 36 L 60 14 L 106 36 L 60 58 Z" />
          <path d="M 14 84 L 60 62 L 106 84 L 60 106 Z" />
          <path d="M 14 132 L 60 110 L 106 132 L 60 154 Z" />
          <path d="M 37 25 L 83 143 M 83 25 L 37 143" stroke={pal.accent} strokeOpacity="0.22" />
        </g>
        {/* Center compass medallion */}
        <circle cx="60" cy="84" r="20" fill={pal.deep} stroke={pal.accent} strokeWidth="2" />
        <path
          d="M 60 68 L 64.5 79.5 L 76 84 L 64.5 88.5 L 60 100 L 55.5 88.5 L 44 84 L 55.5 79.5 Z"
          fill={pal.accent}
        />
        <circle cx="60" cy="84" r="4" fill={pal.main} />
      </svg>
    );
  }

  // Joker cards (Big Joker = rank 2, Small Joker = rank 1)
  if (suit === Suit.Joker) {
    const isBig = rank >= 2;
    const primary = isBig ? "#dc2626" : "#1d4ed8";
    const secondary = isBig ? "#f59e0b" : "#64748b";
    const bgTint = isBig ? "#fff7ed" : "#f0f9ff";
    const isZh = lang === "zh";

    const renderJokerCorner = () => (
      <g>
        {isBig ? (
          <path
            d="M 10 23 L 12.5 11 L 16.8 16 L 20.5 7 L 24.2 16 L 28.5 11 L 31 23 Z"
            fill={secondary}
            stroke={primary}
            strokeWidth="1.1"
          />
        ) : (
          <path
            d="M 20.5 7 L 23.4 13 L 30 13.9 L 25.2 18.6 L 26.3 25 L 20.5 22 L 14.7 25 L 15.8 18.6 L 11 13.9 L 17.6 13 Z"
            fill={primary}
          />
        )}
        {isZh ? (
          <>
            <text
              x="20.5"
              y="49"
              textAnchor="middle"
              fill={primary}
              fontFamily={FONT_STACK}
              fontSize="24"
              fontWeight="900"
            >
              {isBig ? "大" : "小"}
            </text>
            <text
              x="20.5"
              y="72"
              textAnchor="middle"
              fill={primary}
              fontFamily={FONT_STACK}
              fontSize="24"
              fontWeight="900"
            >
              王
            </text>
          </>
        ) : (
          <>
            <text
              x="20.5"
              y="45"
              textAnchor="middle"
              fill={primary}
              fontFamily={FONT_STACK}
              fontSize="16"
              fontWeight="900"
              letterSpacing="-0.6"
            >
              {isBig ? "BIG" : "SM"}
            </text>
            <text
              x="20.5"
              y="62"
              textAnchor="middle"
              fill={primary}
              fontFamily={FONT_STACK}
              fontSize="13.5"
              fontWeight="800"
              letterSpacing="-0.5"
            >
              JKR
            </text>
          </>
        )}
      </g>
    );

    return (
      <svg
        viewBox="0 0 120 168"
        width={width}
        height={height}
        className={className}
        style={style}
        role="img"
        aria-label={isBig ? "Big Joker" : "Small Joker"}
      >
        <rect
          x="1"
          y="1"
          width="118"
          height="166"
          rx="10"
          fill={isTrump ? "#fffdf2" : "#ffffff"}
          stroke={isTrump ? "#d97706" : primary}
          strokeWidth="1.6"
        />
        {/* Top-left extra-jumbo index */}
        {renderJokerCorner()}
        {/* Trump badge cleanly tucked below index inside exposed strip */}
        {isTrump && (
          <g>
            <rect x="6" y="78" width="29" height="22" rx="6" fill="#f59e0b" />
            <text
              x="20.5"
              y="94"
              textAnchor="middle"
              fill="#ffffff"
              fontFamily={FONT_STACK}
              fontSize="15"
              fontWeight="900"
            >
              {trumpBadgeChar}
            </text>
          </g>
        )}
        {/* Bottom-right mirrored index */}
        <g transform="rotate(180 60 84)">{renderJokerCorner()}</g>

        {/* Centerpiece Joker Medallion */}
        <rect x="39" y="26" width="42" height="116" rx="8" fill={bgTint} stroke={primary} strokeOpacity="0.35" strokeWidth="1.4" />
        {/* Jester Crown Emblem */}
        <g transform="translate(60 72) scale(0.86)">
          <circle cx="0" cy="0" r="22" fill={primary} fillOpacity="0.1" />
          <path
            d="M -18 10 L -15 -10 L -5 -1 L 0 -17 L 5 -1 L 15 -10 L 18 10 Z"
            fill={primary}
          />
          <rect x="-18" y="10" width="36" height="6" rx="2" fill={secondary} />
          <circle cx="-15" cy="-12" r="3" fill={secondary} />
          <circle cx="0" cy="-19" r="3.4" fill={secondary} />
          <circle cx="15" cy="-12" r="3" fill={secondary} />
        </g>
        {/* Bottom Ribbon */}
        <rect x="41" y="104" width="38" height="24" rx="6" fill={primary} />
        <text
          x="60"
          y="121"
          textAnchor="middle"
          fill="#ffffff"
          fontFamily={FONT_STACK}
          fontSize={isZh ? "14" : "10"}
          fontWeight="900"
        >
          {isZh ? (isBig ? "大王" : "小王") : isBig ? "BIG" : "SMALL"}
        </text>
      </svg>
    );
  }

  // Standard Suit Cards (A, 2-10, J, Q, K)
  const color = getSuitColor(suit, fourColor);
  const tint = getSuitTint(suit, fourColor);
  const rankText = getRankText(rank);
  const isTen = rank === 10;
  const isAce = rank === 1 || rank === 14;
  const isCourt = rank >= 11 && rank <= 13;
  const pipLayout = PIP_LAYOUTS[rank];

  const renderCornerIndex = () => (
    <g>
      <text
        x={isTen ? "18" : "20.5"}
        y={isTen ? "34" : "36"}
        textAnchor="middle"
        fill={color}
        fontFamily={FONT_STACK}
        fontSize={isTen ? "27" : "36"}
        fontWeight="900"
        letterSpacing={isTen ? "-2.6" : "-0.5"}
      >
        {rankText}
      </text>
      <SuitSymbol suit={suit} cx={isTen ? 18 : 20.5} cy={59} size={25} color={color} />
    </g>
  );

  return (
    <svg
      viewBox="0 0 120 168"
      width={width}
      height={height}
      className={className}
      style={style}
      role="img"
      aria-label={`${rankText} of ${suit}`}
    >
      {/* Crisp card stock */}
      <rect
        x="1"
        y="1"
        width="118"
        height="166"
        rx="10"
        fill={isTrump ? "#fffdf4" : "#ffffff"}
        stroke={isTrump ? "#d97706" : "#cbd5e1"}
        strokeWidth="1.5"
      />

      {/* Top-left Extra-Jumbo Corner Index (fits cleanly inside mobile & desktop exposed strips) */}
      {renderCornerIndex()}

      {/* Trump indicator tucked cleanly right beneath top-left suit icon */}
      {isTrump && (
        <g>
          <rect x="6" y="76" width="29" height="22" rx="6" fill="#f59e0b" />
          <text
            x="20.5"
            y="92"
            textAnchor="middle"
            fill="#ffffff"
            fontFamily={FONT_STACK}
            fontSize="15"
            fontWeight="900"
          >
            {trumpBadgeChar}
          </text>
        </g>
      )}

      {/* Bottom-right mirrored corner index */}
      <g transform="rotate(180 60 84)">{renderCornerIndex()}</g>

      {/* Center Artwork */}
      {isAce && (
        <g>
          <circle cx="60" cy="84" r="26" fill={tint} stroke={color} strokeOpacity="0.22" strokeWidth="1.5" />
          <SuitSymbol suit={suit} cx={60} cy={84} size={38} color={color} />
        </g>
      )}

      {isCourt && (
        <g>
          <rect x="39" y="26" width="42" height="116" rx="8" fill={tint} stroke={color} strokeOpacity="0.32" strokeWidth="1.4" />
          {/* Royal emblem for K / Q / J */}
          {rank === 13 && (
            <g transform="translate(60 52) scale(0.88)">
              <path d="M -16 8 L -14 -8 L -6 0 L 0 -12 L 6 0 L 14 -8 L 16 8 Z" fill="#f59e0b" stroke={color} strokeWidth="1.2" />
              <rect x="-16" y="8" width="32" height="4.5" rx="2" fill={color} />
            </g>
          )}
          {rank === 12 && (
            <g transform="translate(60 52) scale(0.88)">
              <path d="M -15 8 L -12 -5 L -5 1 L 0 -11 L 5 1 L 12 -5 L 15 8 Z" fill={color} fillOpacity="0.88" />
              <circle cx="0" cy="-12" r="2.8" fill="#f59e0b" />
              <circle cx="-12" cy="-7" r="2.2" fill="#f59e0b" />
              <circle cx="12" cy="-7" r="2.2" fill="#f59e0b" />
              <rect x="-15" y="8" width="30" height="4" rx="2" fill="#f59e0b" />
            </g>
          )}
          {rank === 11 && (
            <g transform="translate(60 52) scale(0.88)">
              <path d="M -13 -9 L 13 -9 L 13 1 C 13 8 6 12 0 14 C -6 12 -13 8 -13 1 Z" fill={color} fillOpacity="0.18" stroke={color} strokeWidth="1.8" />
              <path d="M 0 -5 L 4 2 L 0 9 L -4 2 Z" fill="#f59e0b" />
            </g>
          )}
          {/* Bold Center Suit */}
          <SuitSymbol suit={suit} cx={60} cy={92} size={30} color={color} />
          {/* Bottom court badge */}
          <text
            x="60"
            y="132"
            textAnchor="middle"
            fill={color}
            fillOpacity="0.7"
            fontFamily={FONT_STACK}
            fontSize="16"
            fontWeight="900"
          >
            {rankText}
          </text>
        </g>
      )}

      {pipLayout && (
        <g>
          {pipLayout.pts.map(([px, py, inv], idx) => (
            <SuitSymbol
              key={idx}
              suit={suit}
              cx={px}
              cy={py}
              size={pipLayout.size}
              color={color}
              inverted={Boolean(inv)}
            />
          ))}
        </g>
      )}
    </svg>
  );
};
