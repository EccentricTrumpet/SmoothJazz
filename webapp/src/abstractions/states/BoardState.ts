import { Cards, OptionsState, TrumpState } from ".";
import { GamePhase, MatchPhase } from "../enums";
import { IControl } from "../IControl";
import { CalledCard } from "../updates";

export class BoardState {
    control?: IControl;

    constructor(
        public deck: Cards = [],
        public kitty: Cards = [],
        public trash: Cards = [],
        public trump = new TrumpState(),
        public options = new OptionsState(),
        public score = 0,
        public activePID = -1,
        public kittyPID = -1,
        public winnerPID = -1,
        public defenders: number[] = [],
        public game = GamePhase.Draw,
        public match = MatchPhase.Created,
        public calledCards: CalledCard[] = [],
        public turnDeadline: number | null = null,
        public turnTimeout = 0,
    ) {}

    update = (next: {
        deck?: Cards;
        kitty?: Cards;
        trash?: Cards;
        trump?: TrumpState;
        options?: OptionsState;
        score?: number;
        activePID?: number;
        kittyPID?: number;
        winnerPID?: number;
        defenders?: number[];
        game?: GamePhase;
        match?: MatchPhase;
        calledCards?: CalledCard[];
        turnDeadline?: number | null;
        turnTimeout?: number;
    }) => new BoardState(
        next?.deck ?? this.deck,
        next?.kitty ?? this.kitty,
        next?.trash ?? this.trash,
        next?.trump ?? this.trump,
        next?.options ?? this.options,
        next?.score ?? this.score,
        next?.activePID ?? this.activePID,
        next?.kittyPID ?? this.kittyPID,
        next?.winnerPID ?? this.winnerPID,
        next?.defenders ?? this.defenders,
        next?.game ?? this.game,
        next?.match ?? this.match,
        next?.calledCards ?? this.calledCards,
        next?.turnDeadline !== undefined ? next.turnDeadline : this.turnDeadline,
        next?.turnTimeout ?? this.turnTimeout,
    );
}