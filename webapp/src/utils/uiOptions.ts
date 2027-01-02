export type Language = "en" | "zh";
export type AnimationSpeed = "slow" | "normal" | "fast" | "instant";
export type CardBackStyle = "red" | "blue" | "emerald" | "gold";
export type DeckStyle = "classic" | "high-contrast";
export type ThemeMode = "dark" | "light";
export type CardSizeMode = "normal" | "large" | "xlarge";

export interface UIOptions {
  language: Language;
  animationSpeed: AnimationSpeed;
  cardBack: CardBackStyle;
  deckStyle: DeckStyle;
  cardSize: CardSizeMode;
  theme: ThemeMode;
  fanOut: boolean;
  dockZoom: boolean;
  autoSuggestPlay: boolean;
  soundEnabled: boolean;
  quickDoubleTap: boolean;
}

const STORAGE_KEY = "smoothjazz_ui_options";

export const DEFAULT_UI_OPTIONS: UIOptions = {
  language: "en",
  animationSpeed: "normal",
  cardBack: "red",
  deckStyle: "high-contrast",
  cardSize: "large",
  theme: "dark",
  fanOut: true,
  dockZoom: true,
  autoSuggestPlay: false,
  soundEnabled: true,
  quickDoubleTap: true,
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
    appSubtitle: "Play Sheng Ji (Tractor) with friends or AaronAI on mobile & desktop.",
    newMatch: "New Match",
    joinMatch: "Join Match",
    rules: "Rules",
    tutorial: "Tutorial",
    options: "UI Options",
    home: "Home",
    close: "Close",
    done: "Done",
    // New Match page
    createMatchTitle: "Create a new match",
    playerName: "Player name",
    namePlaceholder: "Name",
    numPlayers: "Number of players",
    players4: "4 players (2 decks)",
    players5: "5 players (2 decks, fluid partnerships)",
    players6: "6 players (3 decks)",
    players7: "7 players (3 decks, fluid partnerships)",
    players8: "8 players (4 decks)",
    aiPlayersLabel: "AI players (AaronAI bots)",
    aiNone: "0 AI bots (all human players)",
    aiSolo: "AI bots (Solo vs AI)",
    aiBotSingular: "AI bot",
    aiBotPlural: "AI bots",
    aiDifficultyLabel: "AI difficulty",
    aiEasy: "Rookie (Easy — casual & naive)",
    aiMedium: "Standard (Medium — balanced AaronAI)",
    aiHard: "Master (Hard — team-aware & card counting)",
    aiEasyShort: "AI: Rookie",
    aiMediumShort: "AI: Standard",
    aiHardShort: "AI: Master",
    settingsSummary: "Match Rules & Settings",
    fluidPartnerships: "Fluid partnerships (Call-a-Friend / 找朋友)",
    debugMode: "Debug mode (control all hands)",
    gameLogs: "Game logs",
    autoDeal: "Auto deal cards",
    chaoDi: "Chao Di (counter-bid kitty / 抄底)",
    noTrumpCrossing: "Allow No-Trump boss crossing (无主过河)",
    pointsThreshold: "Points threshold per deck",
    minPoints: "Minimum points range bonus (e.g. 15)",
    kittyMultiplier: "Kitty multiplier (扣底倍数)",
    multiplierExp: "Exponential (2x / 4x / 8x / 16x)",
    multiplierLin: "Linear (2x / 4x / 6x / 8x)",
    turnTimeout: "Action timer per turn",
    noLimit: "No limit",
    seconds15: "15 seconds",
    seconds30: "30 seconds",
    seconds60: "60 seconds",
    cardCountingSummary: "Card Counting Assistance (Beginner)",
    ccVoidSuits: "Track which player is out of which suit",
    ccPairs: "Track whether a player may still have pairs",
    ccCardHolders: "Track remaining cards & possible holders",
    ccPossibleHands: "Track which cards each player may have",
    startMatch: "Start",
    // Join Match page
    joinMatchTitle: "Join a match",
    matchIdLabel: "Match ID",
    joinBtn: "Join",
    rejoinBtn: "Rejoin",
    activeMatches: "Active & Recent Matches",
    emptyLobby: "Empty lobby",
    playersWord: "players",
    errEnterName: "Please enter your player name first.",
    errNotFound: "Match was not found.",
    // Match page
    connecting: "Connecting to Match",
    lobby: "Lobby",
    paused: "Paused",
    matchOver: "Match Over",
    drawing: "Drawing",
    bidOrKitty: "Bid / Kitty",
    hideKitty: "Hide Kitty",
    playing: "Playing",
    roundComplete: "Round Over",
    waiting: "Waiting...",
    trump: "Trump",
    noTrump: "No Trump",
    score: "Score",
    deck: "Deck",
    share: "Share",
    copied: "✓ Copied",
    kitty: "Kitty",
    lastTrick: "Last",
    counter: "Counter",
    logs: "Logs",
    pause: "Pause",
    resume: "Resume",
    resumeMatch: "Resume Match",
    defender: "Defender",
    defenderShort: "Def",
    attacker: "Attacker",
    attackerShort: "Atk",
    teammate: "Teammate",
    seatAcross: "Across",
    seatLeft: "Left",
    seatRight: "Right",
    seatSelf: "You",
    ready: "Ready",
    lv: "Lv",
    yourTurn: "YOUR TURN",
    selected: "Selected",
    hand: "Hand",
    drawCard: "Draw Card",
    claimKitty: "Claim Kitty",
    bidTrump: "Bid Trump",
    play: "Play",
    chaoDiBtn: "Chao Di",
    nextGame: "Next Game",
    waitingOthers: "Waiting for other players...",
    matchEndedHome: "Match Ended · Home",
    clear: "Clear",
    addAi: "+ Add AaronAI",
    fillAi: "Fill with AI & Start",
    copyInvite: "Copy Invite Link",
    leave: "Leave",
    matchLobby: "Match Lobby",
    waitingForPlayers: "Waiting for players",
    youTag: "(You)",
    controllingTag: "(Controlling)",
    partnerCard: "Partner Card",
    tapClaimKitty: "Tap to Claim Kitty",
    tapDrawCard: "Tap to Draw",
    releaseBid: "⬆ Release to Bid Trump",
    releaseKitty: "⬆ Release to Hide Kitty",
    releasePlay: "⬆ Release to Play Card(s)",
    hiddenKitty: "Hidden Kitty",
    previousTrick: "Previous Trick",
    noPreviousTrick: "No completed trick yet.",
    bidWindowHint: "Select level card(s) to Bid / Counter-bid, or Claim Kitty",
    kittyHint: "Select cards to bury in the Kitty",
    trumpBadgeChar: "★",
    // Card counter modal
    counterTitle: "Card Counting Assistant",
    playerSuitStatus: "Player Suit & Pair Status",
    voidIn: "Void in",
    noneDetected: "None detected",
    noPairsIn: "No pairs in",
    mayHoldPairs: "May hold pairs in all suits",
    remainingUnplayed: "Remaining Unplayed Cards",
    possibleByPlayer: "Possible Cards by Player",
    cardsWord: "cards",
    leftWord: "left",
    suitTrump: "Trump",
    suitSpades: "♠ Spades",
    suitHearts: "♥ Hearts",
    suitClubs: "♣ Clubs",
    suitDiamonds: "♦ Diamonds",
    autoSuggestShort: "Auto-Hint",
    autoSuggestOn: "Auto-Hint ON",
    manualHint: "Hint",
    hint_leadAce: "Lead off-suit Ace",
    hint_leadPair: "Lead strong off-suit pair",
    hint_leadSafe: "Safe 0-point lead",
    hint_feedTeammate: "Feed points to teammate",
    hint_beatMinimally: "Beat opponent minimally",
    hint_followLow: "Follow suit with lowest card",
    hint_ruffPoints: "Trump to capture points",
    hint_sloughSafe: "Void — slough 0-point card",
    hint_followPair: "Mandatory pair follow",
    hint_ruffPair: "Ruff with trump pair",
    hint_buryKitty: "Bury low 0-point off-suit cards",
    hint_bidTrump: "Declare trump with level card(s)",
    waitingClaimKitty: "Waiting for",
    toClaimKitty: "to claim Kitty",
    roundSummaryTitle: "Round Summary",
    defendersHeld: "Defenders Held!",
    attackersWon: "Attackers Took Over!",
    baseScore: "Trick Points",
    kittyBonus: "Kitty Capture Bonus",
    finalScore: "Final Score",
    revealedKitty: "Revealed Kitty",
    levelUpdates: "Level Updates",
    soundEffects: "Sound Effects",
    quickChat: "Chat",
    chatPlaceholder: "Type a quick message...",
    sendBtn: "Send",
    chatHurry: "Hurry up! ⏱️",
    chatNicePlay: "Nice play! 👏",
    chatThanksPoints: "Thanks for the points! 💰",
    chatTeamwork: "Great teamwork! 🤝",
    chatOops: "Oops, my bad! 😅",
    trumpsLeftShort: "Trumps",
    ptsLeftShort: "Pts left",
    statsBtn: "Stats",
    statsTitle: "Match Stats & History",
    totalRounds: "Rounds Played",
    winRate: "Win Rate",
    bestStreak: "Best Win Streak",
    kittyCaptures: "Kitty Captures",
    byDifficulty: "Win Rate by Mode",
    modeMultiplayer: "Multiplayer",
    recentRounds: "Recent Rounds",
    noRoundsYet: "Complete a round to start tracking your win rate and replay log.",
    resetStats: "Reset Stats",
    wonBadge: "WIN",
    lostBadge: "LOSS",
  },
  zh: {
    appSubtitle: "支持手机与电脑端畅玩升级（拖拉机），支持好友联机或 AaronAI 人机对战。",
    newMatch: "创建房间",
    joinMatch: "加入房间",
    rules: "规则",
    tutorial: "新手教程",
    options: "界面设置",
    home: "首页",
    close: "关闭",
    done: "完成",
    // New Match page
    createMatchTitle: "创建新房间",
    playerName: "玩家昵称",
    namePlaceholder: "请输入昵称",
    numPlayers: "玩家人数",
    players4: "4人局（两副牌）",
    players5: "5人局（两副牌，找朋友）",
    players6: "6人局（三副牌）",
    players7: "7人局（三副牌，找朋友）",
    players8: "8人局（四副牌）",
    aiPlayersLabel: "AI 机器人（AaronAI）",
    aiNone: "0 个机器人（全真人对战）",
    aiSolo: "个机器人（单人打 AI）",
    aiBotSingular: "个机器人",
    aiBotPlural: "个机器人",
    aiDifficultyLabel: "AI 难度等级",
    aiEasy: "傻瓜级（新手 · 随机出牌）",
    aiMedium: "普通级（标准 · AaronAI）",
    aiHard: "大师级（最强 · 记牌配合垫分）",
    aiEasyShort: "AI: 傻瓜",
    aiMediumShort: "AI: 普通",
    aiHardShort: "AI: 大师",
    settingsSummary: "房间规则与设置",
    fluidPartnerships: "找朋友模式（动态组队）",
    debugMode: "调试模式（控制全部手牌）",
    gameLogs: "公开出牌记录",
    autoDeal: "自动发牌",
    chaoDi: "允许抄底（反底牌）",
    noTrumpCrossing: "允许无主过河（过必打级）",
    pointsThreshold: "每副牌升级分档",
    minPoints: "低分额外升级门槛（如 15 分）",
    kittyMultiplier: "抠底倍数算法",
    multiplierExp: "指数翻倍（2x / 4x / 8x / 16x）",
    multiplierLin: "线性翻倍（2x / 4x / 6x / 8x）",
    turnTimeout: "每步出牌限时",
    noLimit: "不限时",
    seconds15: "15 秒",
    seconds30: "30 秒",
    seconds60: "60 秒",
    cardCountingSummary: "记牌器辅助（新手选项）",
    ccVoidSuits: "记录各玩家缺门花色",
    ccPairs: "记录各玩家是否可能还有对子",
    ccCardHolders: "记录剩余未出大牌及可能持有者",
    ccPossibleHands: "推测各玩家可能持有的花色牌",
    startMatch: "开始建房",
    // Join Match page
    joinMatchTitle: "加入房间",
    matchIdLabel: "房间号",
    joinBtn: "加入",
    rejoinBtn: "重连",
    activeMatches: "进行中与最近房间",
    emptyLobby: "暂无玩家",
    playersWord: "人",
    errEnterName: "请先输入你的昵称。",
    errNotFound: "未找到该房间号。",
    // Match page
    connecting: "正在连接房间",
    lobby: "等待开局",
    paused: "已暂停",
    matchOver: "比赛结束",
    drawing: "摸牌中",
    bidOrKitty: "亮主 / 拿底",
    hideKitty: "埋底牌",
    playing: "出牌中",
    roundComplete: "本局结束",
    waiting: "等待中...",
    trump: "主牌",
    noTrump: "无主",
    score: "闲家分",
    deck: "牌堆",
    share: "分享",
    copied: "✓ 已复制",
    kitty: "底牌",
    lastTrick: "上一墩",
    counter: "记牌",
    logs: "记录",
    pause: "暂停",
    resume: "继续",
    resumeMatch: "恢复对局",
    defender: "庄家方",
    defenderShort: "庄",
    attacker: "闲家方",
    attackerShort: "闲",
    teammate: "队友",
    seatAcross: "对家",
    seatLeft: "上家",
    seatRight: "下家",
    seatSelf: "自己",
    ready: "已就绪",
    lv: "打",
    yourTurn: "轮到你出牌",
    selected: "已选",
    hand: "手牌",
    drawCard: "摸牌",
    claimKitty: "拿底牌",
    bidTrump: "亮主 / 反主",
    play: "出牌",
    chaoDiBtn: "抄底",
    nextGame: "下一局",
    waitingOthers: "等待其他玩家准备...",
    matchEndedHome: "比赛结束 · 返回首页",
    clear: "重选",
    addAi: "+ 添加机器人",
    fillAi: "机器人补满开局",
    copyInvite: "复制邀请链接",
    leave: "离开房间",
    matchLobby: "房间大厅",
    waitingForPlayers: "等待玩家加入",
    youTag: "（你）",
    controllingTag: "（控制中）",
    partnerCard: "找朋友牌",
    tapClaimKitty: "点击拿底牌",
    tapDrawCard: "点击摸牌",
    releaseBid: "⬆ 松手亮主 / 反主",
    releaseKitty: "⬆ 松手埋底牌",
    releasePlay: "⬆ 松手出牌",
    hiddenKitty: "底牌",
    previousTrick: "上一墩回顾",
    noPreviousTrick: "还没有已完成的出牌墩。",
    bidWindowHint: "可点击级牌亮主/反主，或拿底牌进入埋底",
    kittyHint: "请选出要埋入底牌的张数",
    trumpBadgeChar: "主",
    // Card counter modal
    counterTitle: "记牌器助手",
    playerSuitStatus: "玩家缺门与对子状态",
    voidIn: "已缺门",
    noneDetected: "暂未发现缺门",
    noPairsIn: "已无对子",
    mayHoldPairs: "各花色均可能有对子",
    remainingUnplayed: "剩余未出牌",
    possibleByPlayer: "各玩家可能持牌",
    cardsWord: "张",
    leftWord: "张未出",
    suitTrump: "主牌",
    suitSpades: "♠ 黑桃",
    suitHearts: "♥ 红桃",
    suitClubs: "♣ 梅花",
    suitDiamonds: "♦ 方块",
    autoSuggestShort: "自动提示",
    autoSuggestOn: "自动提示已开启",
    manualHint: "提示",
    hint_leadAce: "领出副牌 A 拿先手",
    hint_leadPair: "领出副牌大对子",
    hint_leadSafe: "安全领出无分牌",
    hint_feedTeammate: "给队友垫分牌",
    hint_beatMinimally: "最小牌压过对手",
    hint_followLow: "跟同花色最小无分牌",
    hint_ruffPoints: "主牌毙牌拿分",
    hint_sloughSafe: "缺门垫最小无分牌",
    hint_followPair: "必须跟同花色对子",
    hint_ruffPair: "主牌对子毙对子",
    hint_buryKitty: "埋低分/无分副牌保主",
    hint_bidTrump: "用级牌亮主",
    waitingClaimKitty: "等待",
    toClaimKitty: "拿底牌",
    roundSummaryTitle: "本局结算",
    defendersHeld: "庄家守庄成功！",
    attackersWon: "闲家上台成功！",
    baseScore: "牌面得分",
    kittyBonus: "抠底加分",
    finalScore: "本局总分",
    revealedKitty: "底牌揭晓",
    levelUpdates: "升级变动",
    soundEffects: "游戏音效",
    quickChat: "快捷聊天",
    chatPlaceholder: "输入简短消息...",
    sendBtn: "发送",
    chatHurry: "快点出牌！⏱️",
    chatNicePlay: "好牌！👏",
    chatThanksPoints: "谢谢垫分！💰",
    chatTeamwork: "配合默契！🤝",
    chatOops: "不好意思，打错了 😅",
    trumpsLeftShort: "余主",
    ptsLeftShort: "余分",
    statsBtn: "战绩",
    statsTitle: "对局战绩与历史",
    totalRounds: "已完成局数",
    winRate: "总胜率",
    bestStreak: "最高连胜",
    kittyCaptures: "成功抠底",
    byDifficulty: "分难度胜率",
    modeMultiplayer: "真人联机",
    recentRounds: "近期战绩回顾",
    noRoundsYet: "完成一局后将自动记录胜率、连胜和历史对局。",
    resetStats: "清空战绩",
    wonBadge: "胜",
    lostBadge: "负",
  },
};

export function t(lang: Language, key: string): string {
  return STRINGS[lang]?.[key] || STRINGS.en[key] || key;
}

const ERROR_ZH_TITLES: Record<string, string> = {
  "Invalid play": "无效出牌",
  "Invalid action": "当前无法操作",
  "Invalid bid": "亮主无效",
  "Invalid chao di": "抄底无效",
  "Invalid kitty": "埋底无效",
  "Invalid cards": "手牌无效",
  "Match paused": "对局已暂停",
  "Cannot pause": "无法暂停",
  "Cannot resume": "无法恢复",
  "Cannot leave": "无法离开",
  "Toss failed": "甩牌失败",
  "Illegal format for pair": "必须跟对子",
  "Illegal format for tractor": "必须跟拖拉机",
  "Match in progress": "对局已开始",
};

const ERROR_ZH_MESSAGES: Record<string, string> = {
  "Must follow suit.": "必须跟同花色牌（已为你蓝框高亮可选牌）。",
  "Wrong number of cards.": "出牌张数必须与领出张数一致。",
  "Leading play must be suited.": "领出必须全部为同一花色（或全为主牌）。",
  "Must play at least 1 card.": "请至少选择一张牌。",
  "It's not your turn.": "当前还没有轮到你操作。",
  "You can't do that right now.": "当前阶段无法执行该操作。",
  "You must bid trump ranks or joker pairs.": "只能用当前级牌或一对大小王亮主。",
  "Your bid wasn't high enough.": "亮主牌力不够大，无法反主。",
  "You can only fortify your bid.": "你只能用同花色级牌加固自己的主牌。",
  "Resume the match to continue playing.": "请先点击恢复对局再继续出牌。",
  "There are available pairs to play.": "手里有同花色对子，必须优先跟对子。",
  "There are available tractors to play.": "手里有同花色拖拉机，必须优先跟拖拉机。",
  "You don't have those cards.": "你手中没有这些牌。",
};

export function translateServerError(
  lang: Language,
  title: string,
  message: string
): { title: string; message: string } {
  if (lang !== "zh") return { title, message };
  const zhTitle = ERROR_ZH_TITLES[title] || title;
  let zhMsg = ERROR_ZH_MESSAGES[message] || message;
  if (message.startsWith("Wrong number of cards (expected")) {
    const m = message.match(/expected (\d+)/);
    zhMsg = m ? `埋底牌张数错误，请选择 ${m[1]} 张牌。` : "埋底牌张数错误。";
  } else if (message.startsWith("Another player holds a higher card")) {
    zhMsg = "其他玩家持有更大的同花色牌，甩牌失败！已强制出最小牌并罚分。";
  }
  return { title: zhTitle, message: zhMsg };
}
