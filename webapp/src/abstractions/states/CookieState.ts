export class CookieState {
    name: string;
    debug: boolean;
    logs: boolean;
    autoDeal: boolean;
    chaoDi: boolean;
    noTrumpCrossing: boolean;
    pointsThreshold: number;
    minPoints: number;
    kittyMultiplier: string;

    constructor(jsonObj?: {
        name?: string,
        debug?: boolean,
        logs?: boolean,
        autoDeal?: boolean,
        chaoDi?: boolean,
        noTrumpCrossing?: boolean,
        pointsThreshold?: number,
        minPoints?: number,
        kittyMultiplier?: string,
    }) {
        this.name = jsonObj?.name || "";
        this.debug = jsonObj?.debug || false;
        this.logs = jsonObj?.logs || false;
        this.autoDeal = jsonObj?.autoDeal ?? true;
        this.chaoDi = jsonObj?.chaoDi ?? false;
        this.noTrumpCrossing = jsonObj?.noTrumpCrossing ?? true;
        this.pointsThreshold = jsonObj?.pointsThreshold ?? 20;
        this.minPoints = jsonObj?.minPoints ?? 0;
        this.kittyMultiplier = jsonObj?.kittyMultiplier || "exponential";
    }
}