import { Card } from "../abstractions";
import { Suit } from "../abstractions/enums";
import { TrumpState } from "../abstractions/states";
import { computeCardCounter, TrickRecord } from "./cardCounter";

test("card counter detects void suits and no-pairs accurately", () => {
  const trump = new TrumpState(108, 2, Suit.Spade);
  const tricks: TrickRecord[] = [
    {
      leadPid: 0,
      leadSuit: "H",
      leadHasPair: true,
      plays: [
        { pid: 0, cards: [new Card(1, Suit.Heart, 13), new Card(2, Suit.Heart, 13)] },
        // Player 1 follows Hearts with no pair -> no pairs in Hearts
        { pid: 1, cards: [new Card(3, Suit.Heart, 3), new Card(4, Suit.Heart, 4)] },
        // Player 2 cannot follow Hearts -> void in Hearts
        { pid: 2, cards: [new Card(5, Suit.Club, 3), new Card(6, Suit.Club, 4)] },
      ],
    },
  ];

  const summary = computeCardCounter(tricks, trump, 2, [0, 1, 2, 3], 0, []);
  expect(summary.voidSuitsByPlayer[2]).toContain("H");
  expect(summary.voidSuitsByPlayer[1]).not.toContain("H");
  expect(summary.noPairsByPlayer[1]).toContain("H");
  // Both Kings of Hearts were played so none remain in Hearts (20 pts played out of 200)
  expect(summary.remainingBySuit.H.find((x) => x.key === "H:13")).toBeUndefined();
  expect(summary.remainingPointsUnplayed).toBe(180);
  expect(summary.remainingTrumpsOutside).toBeGreaterThan(0);
});
