export type Language = "en" | "zh";
export type AnimationSpeed = "slow" | "normal" | "fast" | "instant";
export type CardBackStyle = "red" | "blue" | "emerald" | "gold";
export type DeckStyle = "classic" | "high-contrast";
export type ThemeMode = "dark" | "light";

export interface UIOptions {
  language: Language;
  animationSpeed: AnimationSpeed;
  cardBack: CardBackStyle;
  deckStyle: DeckStyle;
  theme: ThemeMode;
  fanOut: boolean;
  dockZoom: boolean;
}

const STORAGE_KEY = "smoothjazz_ui_options";

export const DEFAULT_UI_OPTIONS: UIOptions = {
  language: "en",
  animationSpeed: "normal",
  cardBack: "red",
  deckStyle: "classic",
  theme: "dark",
  fanOut: true,
  dockZoom: true,
};

export function loadUIOptions(): UIOptions {
  if (typeof window === "undefined") return DEFAULT_UI_OPTIONS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_UI_OPTIONS;
    return { ...DEFAULT_UI_OPTIONS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_UI_OPTIONS;
  }
}

export function saveUIOptions(opts: UIOptions): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(opts));
  } catch {
    // Ignore storage quota errors
  }
  applyTheme(opts.theme);
}

export function applyTheme(theme: ThemeMode): void {
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", theme);
  }
}

export function getAnimationDuration(speed: AnimationSpeed): number {
  switch (speed) {
    case "slow":
      return 0.35;
    case "fast":
      return 0.07;
    case "instant":
      return 0;
    default:
      return 0.16;
  }
}

export function getTrickCleanupDelay(speed: AnimationSpeed): number {
  switch (speed) {
    case "slow":
      return 1450;
    case "fast":
      return 450;
    case "instant":
      return 150;
    default:
      return 950;
  }
}

export function getCardBackFilter(style: CardBackStyle): string | undefined {
  switch (style) {
    case "blue":
      return "hue-rotate(210deg) saturate(1.25)";
    case "emerald":
      return "hue-rotate(120deg) saturate(1.15)";
    case "gold":
      return "hue-rotate(42deg) saturate(1.45) brightness(1.08)";
    default:
      return undefined;
  }
}

const STRINGS: Record<Language, Record<string, string>> = {
  en: {
    newMatch: "New Match",
    joinMatch: "Join Match",
    rules: "Rules",
    tutorial: "Tutorial",
    options: "UI Options",
    lobby: "Lobby",
    paused: "Paused",
    matchOver: "Match Over",
    drawing: "Drawing",
    bidOrKitty: "Bid / Claim Kitty",
    hideKitty: "Hide Kitty",
    playing: "Playing",
    roundComplete: "Round Complete",
    waiting: "Waiting...",
    trump: "Trump",
    noTrump: "No Trump",
    score: "Score",
    deck: "Deck",
    share: "Share",
    copied: "✓ Copied",
    pause: "Pause",
    resume: "Resume",
    logs: "Logs",
    defender: "Defender",
    attacker: "Attacker",
    yourTurn: "YOUR TURN",
    selected: "Selected",
    hand: "Hand",
    drawCard: "Draw Card",
    claimKitty: "Claim Kitty",
    bidTrump: "Bid Trump",
    play: "Play",
    nextGame: "Next Game",
    clear: "Clear",
    addAi: "+ Add AaronAI",
    fillAi: "Fill with AI & Start",
    leave: "Leave",
  },
  zh: {
    newMatch: "创建房间",
    joinMatch: "加入房间",
    rules: "规则",
    tutorial: "新手教程",
    options: "界面设置",
    lobby: "等待中",
    paused: "已暂停",
    matchOver: "比赛结束",
    drawing: "摸牌阶段",
    bidOrKitty: "叫主 / 拿底牌",
    hideKitty: "埋底牌",
    playing: "出牌阶段",
    roundComplete: "本局结束",
    waiting: "等待其他玩家...",
    trump: "主牌",
    noTrump: "无主",
    score: "得分",
    deck: "牌堆",
    share: "分享",
    copied: "✓ 已复制",
    pause: "暂停",
    resume: "继续",
    logs: "记录",
    defender: "庄家方",
    attacker: "闲家方",
    yourTurn: "轮到你了",
    selected: "已选",
    hand: "手牌",
    drawCard: "摸牌",
    claimKitty: "拿底牌",
    bidTrump: "亮主",
    play: "出牌",
    nextGame: "下一局",
    clear: "清空",
    addAi: "+ 添加机器人",
    fillAi: "机器人补满开局",
    leave: "离开",
  },
};

export function t(lang: Language, key: string): string {
  return STRINGS[lang]?.[key] || STRINGS.en[key] || key;
}
