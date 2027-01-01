import { CardCountingOptions, DEFAULT_CARD_COUNTING } from "../../utils/cardCounter";

export class CookieState {
    name: string;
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

    constructor(jsonObj?: {
        name?: string,
        seats?: number,
        debug?: boolean,
        logs?: boolean,
        autoDeal?: boolean,
        chaoDi?: boolean,
        noTrumpCrossing?: boolean,
        pointsThreshold?: number,
        minPoints?: number,
        kittyMultiplier?: string,
        fluidPartnerships?: boolean,
        turnTimeout?: number,
        aiCount?: number,
        aiDifficulty?: "easy" | "medium" | "hard",
        cardCounting?: Partial<CardCountingOptions>,
    }) {
        this.name = jsonObj?.name || "";
        this.seats = jsonObj?.seats ?? 4;
        this.debug = jsonObj?.debug || false;
        this.logs = jsonObj?.logs || false;
        this.autoDeal = jsonObj?.autoDeal ?? true;
        this.chaoDi = jsonObj?.chaoDi ?? false;
        this.noTrumpCrossing = jsonObj?.noTrumpCrossing ?? true;
        this.pointsThreshold = jsonObj?.pointsThreshold ?? 20;
        this.minPoints = jsonObj?.minPoints ?? 0;
        this.kittyMultiplier = jsonObj?.kittyMultiplier || "exponential";
        this.fluidPartnerships = jsonObj?.fluidPartnerships ?? false;
        this.turnTimeout = jsonObj?.turnTimeout ?? 0;
        this.aiCount = jsonObj?.aiCount ?? 0;
        this.aiDifficulty = jsonObj?.aiDifficulty || "medium";
        this.cardCounting = { ...DEFAULT_CARD_COUNTING, ...(jsonObj?.cardCounting || {}) };
    }
}