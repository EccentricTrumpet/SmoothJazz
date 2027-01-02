import { Card } from "../abstractions";
import { Suit } from "../abstractions/enums";
import { TrumpState } from "../abstractions/states";
import {
  suggestBidWithReason,
  suggestKittyCards,
  suggestPlayCards,
  suggestPlayWithReason,
} from "./playSuggestion";

describe("playSuggestion", () => {
  const trump = new TrumpState(108, 2, Suit.Spade);

  test("follows suit and beats opponent single when possible", () => {
    const hand = [
      new Card(1, Suit.Heart, 4),
      new Card(2, Suit.Heart, 10),
      new Card(3, Suit.Heart, 13),
      new Card(4, Suit.Club, 1),
    ];
    const ids = suggestPlayCards({
      hand,
      trump,
      leadCards: [new Card(10, Suit.Heart, 9)],
      winningCards: [new Card(10, Suit.Heart, 9)],
      trickPoints: 0,
      teammateWinning: false,
    });
    expect(ids).toEqual([2]); // ♥10 beats ♥9 minimally
  });

  test("feeds point card when teammate is winning", () => {
    const hand = [
      new Card(1, Suit.Heart, 4),
      new Card(2, Suit.Heart, 10),
      new Card(3, Suit.Heart, 5),
    ];
    const ids = suggestPlayCards({
      hand,
      trump,
      leadCards: [new Card(10, Suit.Heart, 1)],
      winningCards: [new Card(10, Suit.Heart, 1)],
      trickPoints: 0,
      teammateWinning: true,
    });
    expect(ids).toEqual([2]); // Feeds ♥10 (10 pts) to teammate
  });

  test("enforces mandatory pair follow", () => {
    const hand = [
      new Card(1, Suit.Heart, 4),
      new Card(2, Suit.Heart, 4),
      new Card(3, Suit.Heart, 1),
      new Card(4, Suit.Heart, 9),
    ];
    const ids = suggestPlayCards({
      hand,
      trump,
      leadCards: [new Card(10, Suit.Heart, 12), new Card(11, Suit.Heart, 12)],
      winningCards: [new Card(10, Suit.Heart, 12), new Card(11, Suit.Heart, 12)],
      trickPoints: 0,
      teammateWinning: false,
    });
    expect(ids.sort()).toEqual([1, 2]); // Must play ♥4 pair
  });

  test("trumps void trick with points when opponent is winning", () => {
    const hand = [
      new Card(1, Suit.Club, 3),
      new Card(2, Suit.Spade, 6),
      new Card(3, Suit.Spade, 1),
    ];
    const ids = suggestPlayCards({
      hand,
      trump,
      leadCards: [new Card(10, Suit.Heart, 13)],
      winningCards: [new Card(10, Suit.Heart, 13)],
      trickPoints: 10,
      teammateWinning: false,
    });
    expect(ids).toEqual([2]); // Smallest trump ♠6 wins the 10-pt King
  });

  test("suggests burying lowest non-trump non-point cards in kitty", () => {
    const hand = [
      new Card(1, Suit.Spade, 2), // trump
      new Card(2, Suit.Heart, 10), // 10 pts
      new Card(3, Suit.Club, 3), // low non-point
      new Card(4, Suit.Diamond, 4), // low non-point
      new Card(5, Suit.Heart, 1), // Ace
    ];
    const ids = suggestKittyCards(hand, trump, 2);
    expect(ids.sort()).toEqual([3, 4]);
  });

  test("returns tactical reason keys for play and bid suggestions", () => {
    const res = suggestPlayWithReason({
      hand: [new Card(1, Suit.Heart, 4), new Card(2, Suit.Heart, 10)],
      trump,
      leadCards: [new Card(10, Suit.Heart, 1)],
      winningCards: [new Card(10, Suit.Heart, 1)],
      trickPoints: 0,
      teammateWinning: true,
    });
    expect(res.cardIds).toEqual([2]);
    expect(res.reasonKey).toBe("feedTeammate");

    const noTrump = new TrumpState(108, 2, Suit.Joker);
    const bid = suggestBidWithReason(
      [
        new Card(1, Suit.Club, 2),
        new Card(2, Suit.Club, 2),
        new Card(3, Suit.Heart, 2),
        new Card(4, Suit.Club, 9),
      ],
      noTrump
    );
    expect(bid).not.toBeNull();
    expect(bid?.cardIds.sort()).toEqual([1, 2]);
    expect(bid?.reasonKey).toBe("bidTrump");
  });
});
