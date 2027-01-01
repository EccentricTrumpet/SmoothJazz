export interface CalledCard {
    suit: string;
    rank: number;
    occurrence: number;
    seen: number;
    found: boolean;
}

export class TeamUpdate {
    kittyPID: number;
    defenders: number[];
    calledCards?: CalledCard[];

    constructor(jsonObj: any) {
        this.kittyPID = Number(jsonObj['kittyPid']);
        this.defenders = jsonObj['defenders'].map(Number);
        this.calledCards = jsonObj['calledCards'];
    }
}