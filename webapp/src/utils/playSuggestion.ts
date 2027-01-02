import { Card } from "../abstractions";
import { Suit } from "../abstractions/enums";
import { TrumpState } from "../abstractions/states";
import { effectiveSuitOf } from "./cardCounter";

function isTrumpCard(card: Card, trump: TrumpState): boolean {
  return effectiveSuitOf(card, trump) === "TRUMP";
}

function cardPoints(card: Card): number {
  if (card.suit === Suit.Joker) return 0;
  if (card.rank === 5) return 5;
  if (card.rank === 10 || card.rank === 13) return 10;
  return 0;
}

/**
 * Higher number = stronger card within its effective suit (or overall trump).
 */
function cardStrength(card: Card, trump: TrumpState): number {
  if (card.suit === Suit.Joker) {
    return card.rank >= 2 ? 1000 : 900;
  }
  const isLevel = card.rank === trump.rank;
  const isTrumpSuit = trump.suit !== Suit.Joker && trump.suit !== Suit.Unknown && card.suit === trump.suit;
  if (isLevel && isTrumpSuit) return 800;
  if (isLevel) return 700;
  const rankPower = card.rank === 1 ? 14 : card.rank;
  if (isTrumpSuit) return 500 + rankPower;
  return rankPower;
}

function groupByFace(cards: Card[]): Map<string, Card[]> {
  const map = new Map<string, Card[]>();
  for (const c of cards) {
    const key = `${c.suit}:${c.rank}`;
    const arr = map.get(key) || [];
    arr.push(c);
    map.set(key, arr);
  }
  return map;
}

function extractPairs(cards: Card[], trump: TrumpState): Card[][] {
  const groups = groupByFace(cards);
  const pairs: Card[][] = [];
  for (const group of Array.from(groups.values())) {
    let i = 0;
    while (i + 1 < group.length) {
      pairs.push([group[i], group[i + 1]]);
      i += 2;
    }
  }
  pairs.sort((a, b) => cardStrength(a[0], trump) - cardStrength(b[0], trump));
  return pairs;
}

function sortByWeakestNonPoint(cards: Card[], trump: TrumpState): Card[] {
  return [...cards].sort((a, b) => {
    const aTrump = isTrumpCard(a, trump) ? 1 : 0;
    const bTrump = isTrumpCard(b, trump) ? 1 : 0;
    if (aTrump !== bTrump) return aTrump - bTrump;
    const aPts = cardPoints(a);
    const bPts = cardPoints(b);
    if (aPts !== bPts) return aPts - bPts;
    return cardStrength(a, trump) - cardStrength(b, trump);
  });
}

function sortForTeammateFeed(cards: Card[], trump: TrumpState): Card[] {
  return [...cards].sort((a, b) => {
    const aTrump = isTrumpCard(a, trump) ? 1 : 0;
    const bTrump = isTrumpCard(b, trump) ? 1 : 0;
    if (aTrump !== bTrump) return aTrump - bTrump;
    const aPts = cardPoints(a);
    const bPts = cardPoints(b);
    // Prefer feeding highest points (10/K before 5 before 0)
    if (aPts !== bPts) return bPts - aPts;
    return cardStrength(a, trump) - cardStrength(b, trump);
  });
}

/**
 * Suggest cards to bury in the kitty (prefer lowest non-trump, non-point cards).
 */
export function suggestKittyCards(
  hand: Card[],
  trump: TrumpState,
  kittySize: number
): number[] {
  if (hand.length <= kittySize) {
    return hand.map((c) => c.id);
  }
  // Prefer burying short off-suit singletons that are low and non-point
  const suitCounts = new Map<string, number>();
  for (const c of hand) {
    const s = effectiveSuitOf(c, trump);
    suitCounts.set(s, (suitCounts.get(s) || 0) + 1);
  }
  const ranked = [...hand].sort((a, b) => {
    const aTrump = isTrumpCard(a, trump) ? 1 : 0;
    const bTrump = isTrumpCard(b, trump) ? 1 : 0;
    if (aTrump !== bTrump) return aTrump - bTrump;
    const aPts = cardPoints(a);
    const bPts = cardPoints(b);
    if (aPts !== bPts) return aPts - bPts;
    const aStr = cardStrength(a, trump);
    const bStr = cardStrength(b, trump);
    // Keep Aces and Kings/high cards if possible
    const aAce = a.rank === 1 ? 1 : 0;
    const bAce = b.rank === 1 ? 1 : 0;
    if (aAce !== bAce) return aAce - bAce;
    const aSuitCnt = suitCounts.get(effectiveSuitOf(a, trump)) || 0;
    const bSuitCnt = suitCounts.get(effectiveSuitOf(b, trump)) || 0;
    if (aSuitCnt !== bSuitCnt) return aSuitCnt - bSuitCnt;
    return aStr - bStr;
  });
  return ranked.slice(0, kittySize).map((c) => c.id);
}

export interface SuggestPlayInput {
  hand: Card[];
  trump: TrumpState;
  leadCards: Card[];
  winningCards: Card[];
  trickPoints: number;
  teammateWinning: boolean;
}

export type HintReasonKey =
  | "leadAce"
  | "leadPair"
  | "leadSafe"
  | "feedTeammate"
  | "beatMinimally"
  | "followLow"
  | "ruffPoints"
  | "sloughSafe"
  | "followPair"
  | "ruffPair"
  | "buryKitty"
  | "bidTrump";

export interface HintResult {
  cardIds: number[];
  reasonKey: HintReasonKey;
}

/**
 * Suggest cards to bury in the kitty with a tactical explanation key.
 */
export function suggestKittyWithReason(
  hand: Card[],
  trump: TrumpState,
  kittySize: number
): HintResult {
  return {
    cardIds: suggestKittyCards(hand, trump, kittySize),
    reasonKey: "buryKitty",
  };
}

/**
 * Suggest level card(s) to bid trump during Draw phase when no trump is declared yet.
 */
export function suggestBidWithReason(
  hand: Card[],
  trump: TrumpState
): HintResult | null {
  if (hand.length === 0) return null;
  if (trump.suit !== Suit.Joker && trump.suit !== Suit.Unknown) return null;

  const groups = new Map<Suit, Card[]>();
  const suitTotals = new Map<Suit, number>();
  for (const c of hand) {
    if (c.suit !== Suit.Joker && c.suit !== Suit.Unknown) {
      suitTotals.set(c.suit, (suitTotals.get(c.suit) || 0) + 1);
      if (c.rank === trump.rank) {
        const list = groups.get(c.suit) || [];
        list.push(c);
        groups.set(c.suit, list);
      }
    }
  }
  if (groups.size === 0) return null;

  // Prefer pair of level cards, then suit with the most cards in hand
  const ranked = Array.from(groups.entries()).sort(([sA, cA], [sB, cB]) => {
    const aPair = cA.length >= 2 ? 1 : 0;
    const bPair = cB.length >= 2 ? 1 : 0;
    if (aPair !== bPair) return bPair - aPair;
    return (suitTotals.get(sB) || 0) - (suitTotals.get(sA) || 0);
  });

  const [, bestCards] = ranked[0];
  return {
    cardIds: bestCards.length >= 2 ? [bestCards[0].id, bestCards[1].id] : [bestCards[0].id],
    reasonKey: "bidTrump",
  };
}

/**
 * Compute a smart, Shengji-legal card selection along with the tactical reason.
 */
export function suggestPlayWithReason(input: SuggestPlayInput): HintResult {
  const { hand, trump, leadCards, winningCards, trickPoints, teammateWinning } = input;
  if (hand.length === 0) return { cardIds: [], reasonKey: "leadSafe" };

  // 1. LEADING A NEW TRICK
  if (leadCards.length === 0) {
    const offSuitAces = hand.filter((c) => !isTrumpCard(c, trump) && c.rank === 1);
    if (offSuitAces.length > 0) {
      return { cardIds: [offSuitAces[0].id], reasonKey: "leadAce" };
    }
    const offSuit = hand.filter((c) => !isTrumpCard(c, trump));
    const offPairs = extractPairs(offSuit, trump);
    if (offPairs.length > 0) {
      const bestPair = offPairs[offPairs.length - 1];
      return { cardIds: bestPair.map((c) => c.id), reasonKey: "leadPair" };
    }
    const safe = sortByWeakestNonPoint(hand, trump);
    return { cardIds: [safe[0].id], reasonKey: "leadSafe" };
  }

  // 2. FOLLOWING A LED TRICK
  const leadCount = leadCards.length;
  const leadSuit = effectiveSuitOf(leadCards[0], trump);
  const inSuit = hand.filter((c) => effectiveSuitOf(c, trump) === leadSuit);
  const leadPairs = extractPairs(leadCards, trump);
  const winSuit = winningCards.length > 0 ? effectiveSuitOf(winningCards[0], trump) : leadSuit;
  const winStrength =
    winningCards.length > 0
      ? Math.max(...winningCards.map((c) => cardStrength(c, trump)))
      : -1;
  const winnerTrumped = leadSuit !== "TRUMP" && winSuit === "TRUMP";

  // 2a. Single-card follow
  if (leadCount === 1) {
    if (inSuit.length > 0) {
      if (teammateWinning) {
        const pick = sortForTeammateFeed(inSuit, trump)[0];
        return {
          cardIds: [pick.id],
          reasonKey: cardPoints(pick) > 0 ? "feedTeammate" : "followLow",
        };
      }
      if (!winnerTrumped) {
        const beaters = inSuit
          .filter((c) => cardStrength(c, trump) > winStrength)
          .sort((a, b) => cardStrength(a, trump) - cardStrength(b, trump));
        if (beaters.length > 0) {
          return { cardIds: [beaters[0].id], reasonKey: "beatMinimally" };
        }
      }
      return { cardIds: [sortByWeakestNonPoint(inSuit, trump)[0].id], reasonKey: "followLow" };
    }

    // Void in led suit
    if (teammateWinning) {
      const pick = sortForTeammateFeed(hand, trump)[0];
      return {
        cardIds: [pick.id],
        reasonKey: cardPoints(pick) > 0 ? "feedTeammate" : "sloughSafe",
      };
    }
    const trumps = hand
      .filter((c) => isTrumpCard(c, trump))
      .sort((a, b) => cardStrength(a, trump) - cardStrength(b, trump));
    if (leadSuit !== "TRUMP" && trumps.length > 0 && trickPoints >= 5) {
      const winningTrumps = winnerTrumped
        ? trumps.filter((c) => cardStrength(c, trump) > winStrength)
        : trumps;
      if (winningTrumps.length > 0) {
        return { cardIds: [winningTrumps[0].id], reasonKey: "ruffPoints" };
      }
    }
    return { cardIds: [sortByWeakestNonPoint(hand, trump)[0].id], reasonKey: "sloughSafe" };
  }

  // 2b. Multi-card follow
  if (inSuit.length >= leadCount) {
    const chosen: Card[] = [];
    const usedIds = new Set<number>();
    let usedPair = false;

    if (leadPairs.length > 0) {
      const myPairs = extractPairs(inSuit, trump);
      if (!teammateWinning && !winnerTrumped && leadPairs.length === 1 && leadCount === 2) {
        const beatingPair = myPairs.find((p) => cardStrength(p[0], trump) > winStrength);
        if (beatingPair) {
          return { cardIds: beatingPair.map((c) => c.id), reasonKey: "beatMinimally" };
        }
      }
      const pairsNeeded = Math.min(leadPairs.length, myPairs.length);
      for (let i = 0; i < pairsNeeded; i++) {
        usedPair = true;
        for (const c of myPairs[i]) {
          chosen.push(c);
          usedIds.add(c.id);
        }
      }
    }

    const remainingPool = inSuit.filter((c) => !usedIds.has(c.id));
    const orderedPool = teammateWinning
      ? sortForTeammateFeed(remainingPool, trump)
      : sortByWeakestNonPoint(remainingPool, trump);
    for (const c of orderedPool) {
      if (chosen.length >= leadCount) break;
      chosen.push(c);
      usedIds.add(c.id);
    }
    const finalCards = chosen.slice(0, leadCount);
    const hasFedPts = teammateWinning && finalCards.some((c) => cardPoints(c) > 0);
    return {
      cardIds: finalCards.map((c) => c.id),
      reasonKey: usedPair ? "followPair" : hasFedPts ? "feedTeammate" : "followLow",
    };
  }

  // Partial suit follow
  if (inSuit.length > 0) {
    const chosen = [...inSuit];
    const usedIds = new Set(chosen.map((c) => c.id));
    const rest = hand.filter((c) => !usedIds.has(c.id));
    const orderedRest = teammateWinning
      ? sortForTeammateFeed(rest, trump)
      : sortByWeakestNonPoint(rest, trump);
    for (const c of orderedRest) {
      if (chosen.length >= leadCount) break;
      chosen.push(c);
    }
    return {
      cardIds: chosen.slice(0, leadCount).map((c) => c.id),
      reasonKey: teammateWinning ? "feedTeammate" : "followLow",
    };
  }

  // Completely void on multi-card follow
  if (!teammateWinning && leadSuit !== "TRUMP" && leadCount === 2 && leadPairs.length === 1 && trickPoints >= 5) {
    const trumpPairs = extractPairs(
      hand.filter((c) => isTrumpCard(c, trump)),
      trump
    );
    const winningPair = winnerTrumped
      ? trumpPairs.find((p) => cardStrength(p[0], trump) > winStrength)
      : trumpPairs[0];
    if (winningPair) {
      return { cardIds: winningPair.map((c) => c.id), reasonKey: "ruffPair" };
    }
  }

  const sloughPool = teammateWinning
    ? sortForTeammateFeed(hand, trump)
    : sortByWeakestNonPoint(hand, trump);
  return {
    cardIds: sloughPool.slice(0, leadCount).map((c) => c.id),
    reasonKey: teammateWinning ? "feedTeammate" : "sloughSafe",
  };
}

/**
 * Compute a smart, Shengji-legal card selection (returns card IDs to pick).
 */
export function suggestPlayCards(input: SuggestPlayInput): number[] {
  return suggestPlayWithReason(input).cardIds;
}
