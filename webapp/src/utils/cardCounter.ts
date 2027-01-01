import { Card } from "../abstractions";
import { Suit } from "../abstractions/enums";
import { TrumpState } from "../abstractions/states";

export interface CardCountingOptions {
  voidSuits: boolean;
  pairs: boolean;
  cardHolders: boolean;
  possibleHands: boolean;
}

export const DEFAULT_CARD_COUNTING: CardCountingOptions = {
  voidSuits: false,
  pairs: false,
  cardHolders: false,
  possibleHands: false,
};

export function hasAnyCardCounting(opts?: CardCountingOptions): boolean {
  if (!opts) return false;
  return opts.voidSuits || opts.pairs || opts.cardHolders || opts.possibleHands;
}

export type EffectiveSuit = "TRUMP" | "S" | "H" | "C" | "D";

export function effectiveSuitOf(card: Card, trump: TrumpState): EffectiveSuit {
  if (
    card.suit === Suit.Joker ||
    card.rank === trump.rank ||
    (trump.suit !== Suit.Joker && trump.suit !== Suit.Unknown && card.suit === trump.suit)
  ) {
    return "TRUMP";
  }
  return card.suit as EffectiveSuit;
}

function hasPairInCards(cards: Card[]): boolean {
  const seen = new Set<string>();
  for (const c of cards) {
    const k = `${c.suit}:${c.rank}`;
    if (seen.has(k)) return true;
    seen.add(k);
  }
  return false;
}

export interface TrickRecord {
  leadPid: number;
  leadSuit: EffectiveSuit;
  leadHasPair: boolean;
  plays: { pid: number; cards: Card[] }[];
}

export interface CardCounterSummary {
  voidSuitsByPlayer: Record<number, EffectiveSuit[]>;
  noPairsByPlayer: Record<number, EffectiveSuit[]>;
  remainingBySuit: Record<EffectiveSuit, { key: string; label: string; count: number; possiblePids: number[] }[]>;
  remainingTrumpsOutside: number;
  remainingPointsUnplayed: number;
}

const RANK_LABELS: Record<number, string> = { 1: "A", 11: "J", 12: "Q", 13: "K" };
const SUIT_SYMBOLS: Record<string, string> = { S: "♠", H: "♥", C: "♣", D: "♦", J: "🃏" };

export function computeCardCounter(
  tricks: TrickRecord[],
  trump: TrumpState,
  decks: number,
  playerPids: number[],
  viewerPid: number,
  viewerHand: Card[]
): CardCounterSummary {
  const voidSets: Record<number, Set<EffectiveSuit>> = {};
  const noPairSets: Record<number, Set<EffectiveSuit>> = {};
  playerPids.forEach((pid) => {
    voidSets[pid] = new Set();
    noPairSets[pid] = new Set();
  });

  const seenCount = new Map<string, number>();
  const addSeen = (c: Card) => {
    if (c.suit === Suit.Unknown || c.rank === 0) return;
    const k = `${c.suit}:${c.rank}`;
    seenCount.set(k, (seenCount.get(k) || 0) + 1);
  };

  viewerHand.forEach(addSeen);

  let playedPoints = 0;
  const cardPts = (c: Card) =>
    c.suit === Suit.Joker ? 0 : c.rank === 5 ? 5 : c.rank === 10 || c.rank === 13 ? 10 : 0;

  for (const trick of tricks) {
    for (const play of trick.plays) {
      for (const c of play.cards) {
        addSeen(c);
        playedPoints += cardPts(c);
      }
      if (play.pid === trick.leadPid) continue;
      const followedAll = play.cards.every((c) => effectiveSuitOf(c, trump) === trick.leadSuit);
      if (!followedAll) {
        voidSets[play.pid]?.add(trick.leadSuit);
        noPairSets[play.pid]?.add(trick.leadSuit);
      } else if (trick.leadHasPair && !hasPairInCards(play.cards)) {
        noPairSets[play.pid]?.add(trick.leadSuit);
      }
    }
  }

  const remainingBySuit: CardCounterSummary["remainingBySuit"] = {
    TRUMP: [],
    S: [],
    H: [],
    C: [],
    D: [],
  };

  const allSuits: Suit[] = [Suit.Spade, Suit.Heart, Suit.Club, Suit.Diamond];
  const ranks = [1, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2];
  const candidates: Card[] = [
    new Card(-1, Suit.Joker, 2),
    new Card(-2, Suit.Joker, 1),
  ];
  for (const s of allSuits) {
    for (const r of ranks) {
      candidates.push(new Card(-10, s, r));
    }
  }

  const opponents = playerPids.filter((pid) => pid !== viewerPid);

  for (const sample of candidates) {
    const k = `${sample.suit}:${sample.rank}`;
    const remaining = Math.max(0, decks - (seenCount.get(k) || 0));
    if (remaining === 0) continue;
    const eff = effectiveSuitOf(sample, trump);
    const label =
      sample.suit === Suit.Joker
        ? sample.rank === 2
          ? "Big Joker"
          : "Small Joker"
        : `${SUIT_SYMBOLS[sample.suit]}${RANK_LABELS[sample.rank] || sample.rank}`;
    const possiblePids = opponents.filter((pid) => !voidSets[pid]?.has(eff));
    remainingBySuit[eff].push({ key: k, label, count: remaining, possiblePids });
  }

  const voidSuitsByPlayer: Record<number, EffectiveSuit[]> = {};
  const noPairsByPlayer: Record<number, EffectiveSuit[]> = {};
  playerPids.forEach((pid) => {
    voidSuitsByPlayer[pid] = Array.from(voidSets[pid]);
    noPairsByPlayer[pid] = Array.from(noPairSets[pid]);
  });

  const remainingTrumpsOutside = remainingBySuit.TRUMP.reduce((acc, item) => acc + item.count, 0);
  const remainingPointsUnplayed = Math.max(0, decks * 100 - playedPoints);

  return {
    voidSuitsByPlayer,
    noPairsByPlayer,
    remainingBySuit,
    remainingTrumpsOutside,
    remainingPointsUnplayed,
  };
}
