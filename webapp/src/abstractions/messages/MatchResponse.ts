import { CardCountingOptions, DEFAULT_CARD_COUNTING } from "../../utils/cardCounter";
import { Seat } from "../enums";
import { PlayerState } from "../states";

const SEATING: { [id: number]: Seat[] } = {
    4: [Seat.South, Seat.East, Seat.North, Seat.West],
    5: [Seat.South, Seat.East, Seat.North, Seat.North, Seat.West],
    6: [Seat.South, Seat.East, Seat.East, Seat.North, Seat.West, Seat.West],
    7: [Seat.South, Seat.East, Seat.East, Seat.North, Seat.North, Seat.West, Seat.West],
    8: [Seat.South, Seat.East, Seat.East, Seat.North, Seat.North, Seat.North, Seat.West, Seat.West],
};

class MatchSettings {
    seats: number;
    debug: boolean;
    logs: boolean;
    autoDeal: boolean;
    chaoDi: boolean;
    noTrumpCrossing: boolean;
    pointsThreshold: number;
    minPoints: number;
    kittyMultiplier: string;
    fluidPartnerships: boolean;
    turnTimeout: number;
    aiCount: number;
    aiDifficulty: "easy" | "medium" | "hard";
    cardCounting: CardCountingOptions;

    constructor(jsonObj?: any) {
        this.seats = jsonObj && "seats" in jsonObj ? Number(jsonObj["seats"]) : 4;
        this.debug = jsonObj && "debug" in jsonObj ? Boolean(jsonObj["debug"]) : false;
        this.logs = jsonObj && "logs" in jsonObj ? Boolean(jsonObj["logs"]) : false;
        this.autoDeal = jsonObj && "autoDeal" in jsonObj ? Boolean(jsonObj["autoDeal"]) : true;
        this.chaoDi = jsonObj && "chaoDi" in jsonObj ? Boolean(jsonObj["chaoDi"]) : false;
        this.noTrumpCrossing = jsonObj && "noTrumpCrossing" in jsonObj ? Boolean(jsonObj["noTrumpCrossing"]) : true;
        this.pointsThreshold = jsonObj && "pointsThreshold" in jsonObj ? Number(jsonObj["pointsThreshold"]) : 20;
        this.minPoints = jsonObj && "minPoints" in jsonObj ? Number(jsonObj["minPoints"]) : 0;
        this.kittyMultiplier = jsonObj && "kittyMultiplier" in jsonObj ? String(jsonObj["kittyMultiplier"]) : "exponential";
        this.fluidPartnerships = jsonObj && "fluidPartnerships" in jsonObj ? Boolean(jsonObj["fluidPartnerships"]) : this.seats % 2 === 1;
        this.turnTimeout = jsonObj && "turnTimeout" in jsonObj ? Number(jsonObj["turnTimeout"]) : 0;
        this.aiCount = jsonObj && "aiCount" in jsonObj ? Number(jsonObj["aiCount"]) : 0;
        const rawDiff = jsonObj && "aiDifficulty" in jsonObj ? String(jsonObj["aiDifficulty"]) : "medium";
        this.aiDifficulty = rawDiff === "easy" || rawDiff === "hard" ? rawDiff : "medium";
        this.cardCounting = { ...DEFAULT_CARD_COUNTING, ...(jsonObj?.cardCounting || {}) };
    }
}

export const seatOf = (seat: number, southSeat: number, seats: number) => {
    const table = SEATING[seats] || SEATING[4];
    const normalizedSouth = southSeat < 0 ? 0 : southSeat;
    return table[(seat + seats - normalizedSouth) % seats];
};

export class MatchResponse {
    id = -1;
    settings = new MatchSettings();
    players: PlayerState[] = [];

    constructor(jsonText: string) {
        console.log(`raw match response: ${jsonText}`);
        if (jsonText === undefined) return;

        const jsonObj = JSON.parse(jsonText);
        this.id = Number(jsonObj["id"]);
        this.settings = new MatchSettings(jsonObj.settings);
        const southSeat = jsonObj.players.length;

        for (let i = 0; i < southSeat; i++) {
            const player = jsonObj.players[i];
            this.players.push(new PlayerState(
                Number(player.pid),
                player.name,
                Number(player.level),
                seatOf(i, southSeat, this.settings.seats)
            ));
        }
    }
}