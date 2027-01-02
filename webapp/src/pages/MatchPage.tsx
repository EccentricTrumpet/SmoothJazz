import { AnimatePresence } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Manager, Socket } from "socket.io-client";
import { Card, IControl } from "../abstractions";
import { GamePhase, MatchPhase, Suit } from "../abstractions/enums";
import { CardsEvent, JoinEvent, MatchResponse, PlayerEvent, seatOf } from "../abstractions/messages";
import { BoardState, CardState, ErrorState, PlayerState, TrumpState } from "../abstractions/states";
import {
  CardsUpdate, EndUpdate, ErrorUpdate, MatchUpdate, PlayerUpdate, StartUpdate, TeamUpdate
} from "../abstractions/updates";
import { CardCounterModal, Error, PlayingCard, ResponsiveHand, StatsModal, UIOptionsModal } from "../components";
import { STATUS_CODES } from "../Constants";
import {
  computeCardCounter,
  effectiveSuitOf,
  hasAnyCardCounting,
  TrickRecord,
} from "../utils/cardCounter";
import { perfMonitor } from "../utils/perf";
import {
  HintReasonKey,
  suggestBidWithReason,
  suggestKittyWithReason,
  suggestPlayWithReason,
} from "../utils/playSuggestion";
import { playGameSound } from "../utils/sound";
import { OpponentMode, recordRoundResult } from "../utils/matchStats";
import { getBasePath, socketConfig } from "../utils/basePath";
import {
  getAnimationDuration,
  getTrickCleanupDelay,
  loadUIOptions,
} from "../utils/uiOptions";
import { useUIOptions } from "../utils/UIOptionsContext";

function partition<T>(a: T[], cond: (e: T) => boolean): [T[], T[]] {
  return a.reduce(([t, f], e) => cond(e) ? [[...t, e], f] : [t, [...f, e]], [[], []] as [T[], T[]]);
}

const SUIT_SYMBOL: Record<string, string> = {
  S: "♠",
  H: "♥",
  C: "♣",
  D: "♦",
  J: "🃏",
  U: "?",
};

function rankLabel(rank: number): string {
  if (rank === 1 || rank === 14) return "A";
  if (rank === 11) return "J";
  if (rank === 12) return "Q";
  if (rank === 13) return "K";
  return String(rank);
}

function formatCardLabel(card: Card, lang: string): string {
  if (card.suit === Suit.Joker) {
    if (lang === "zh") return card.rank === 2 ? "大王" : "小王";
    return card.rank === 2 ? "Big Joker" : "Small Joker";
  }
  return `${SUIT_SYMBOL[card.suit] || card.suit}${rankLabel(card.rank)}`;
}

const QUICK_EMOJIS = ["👏", "👍", "😂", "🔥", "😱", "🎉"];
const CHAT_PRESET_KEYS = [
  "chatHurry",
  "chatNicePlay",
  "chatThanksPoints",
  "chatTeamwork",
  "chatOops",
] as const;

interface ChatBubble {
  id: number;
  text: string;
  preset: string;
}

interface CompletedTrickSlot {
  pid: number;
  name: string;
  cards: Card[];
}

interface RoundSummaryData {
  defendersWon: boolean;
  baseScore: number;
  finalScore: number;
  kittyBonus: number;
  kittyHolderName: string;
  kittyCards: Card[];
  levelChanges: {
    pid: number;
    name: string;
    prevLevel: number;
    nextLevel: number;
    isDefender: boolean;
  }[];
}

export default function MatchPage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const matchId = Number(id);
  const { state } = useLocation();
  const [name] = useState<string>(state?.name);
  const match = useMemo(() => new MatchResponse(state?.match), [state]);
  const { options: uiOptions, setOptions: setUiOptions, toggleLanguage, lang, tr } = useUIOptions();

  // Redirect to join match if missing required match data
  useEffect(() => {
    if (!state || !name)
      navigate(`/joinMatch?match_id=${matchId}`);
  }, [name, navigate, matchId, state]);

  // Viewport tracking (uses visualViewport when available for accurate mobile Safari/Chrome height)
  const getViewport = () => ({
    width: window.visualViewport?.width || window.innerWidth,
    height: window.visualViewport?.height || window.innerHeight,
  });
  const [viewport, setViewport] = useState(getViewport);

  useEffect(() => {
    const resize = () => setViewport(getViewport());
    window.addEventListener("resize", resize);
    window.visualViewport?.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      window.visualViewport?.removeEventListener("resize", resize);
    };
  }, []);

  // Game states
  const [error, setError] = useState(new ErrorState());
  const [PID, setPID] = useState(-1);
  const [board, setBoard] = useState(new BoardState());
  const [logs, setLogs] = useState([] as string[]);
  const [players, setPlayers] = useState(match?.players);
  const [socket, setSocket] = useState<Socket>();
  const [showKittyModal, setShowKittyModal] = useState(false);
  const [showLogsModal, setShowLogsModal] = useState(false);
  const [showOptionsModal, setShowOptionsModal] = useState(false);
  const [showCounterModal, setShowCounterModal] = useState(false);
  const [showLastTrickModal, setShowLastTrickModal] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showStatsModal, setShowStatsModal] = useState(false);
  const [showChatPopover, setShowChatPopover] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatBubbles, setChatBubbles] = useState<Record<number, ChatBubble>>({});
  const chatTimersRef = useRef<Record<number, number>>({});
  const [lastCompletedTrick, setLastCompletedTrick] = useState<CompletedTrickSlot[]>([]);
  const [trickHistory, setTrickHistory] = useState<TrickRecord[]>([]);
  const [dragPlayActive, setDragPlayActive] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [hintReason, setHintReason] = useState<HintReasonKey | null>(null);
  const [roundSummary, setRoundSummary] = useState<RoundSummaryData | null>(null);
  const [kbFocusedCardId, setKbFocusedCardId] = useState<number | null>(null);

  // Countdown tick for turn action timer
  useEffect(() => {
    if (!board.turnDeadline || board.match !== MatchPhase.Started) {
      setSecondsLeft(null);
      return;
    }
    const updateTick = () => {
      const rem = Math.max(0, Math.ceil((board.turnDeadline! * 1000 - Date.now()) / 1000));
      setSecondsLeft(rem);
    };
    updateTick();
    const interval = window.setInterval(updateTick, 500);
    return () => window.clearInterval(interval);
  }, [board.turnDeadline, board.match]);

  // Prompt before leaving active page
  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  // Establish socket connection (subpath aware for /smoothjazz or /)
  useEffect(() => {
    const cfg = socketConfig();
    const matchSocket = new Manager(cfg.url, { path: cfg.path }).socket("/match");

    matchSocket.on("disconnect", () => console.log('socket disconnected'));
    matchSocket.on("connect", () => {
      setSocket(matchSocket);
      console.log('socket connected');
    });

    return () => {
      matchSocket.off("connect");
      matchSocket.disconnect();
      matchSocket.off("disconnect");
    };
  }, []);

  // Configure socket messages
  useEffect(() => {
    if (!socket)
      return;
    let thisPID = -1;

    const toCardDict = (cards: Card[]) =>
      cards.reduce((dict, card) => dict.set(card.id, card), new Map<number, Card>());

    const addLog = (log: string) => setLogs(p => [...p, log].slice(Math.max(p.length - 40, 0)));

    let currentTrick: TrickRecord | null = null;
    let latestTrump = new TrumpState();
    let queueGeneration = 0;
    let playQueue: Promise<void> = Promise.resolve();

    const enqueuePlayAction = (fn: (gen: number) => Promise<void>) => {
      const gen = queueGeneration;
      playQueue = playQueue
        .then(async () => {
          if (gen !== queueGeneration) return;
          await fn(gen);
        })
        .catch((err) => {
          console.error("Failed processing queued play event:", err);
        });
    };

    const recordTrickPlay = (pid: number, cards: Card[], trickCompleted: boolean) => {
      if (!currentTrick) {
        const seen = new Set<string>();
        let hasPair = false;
        for (const c of cards) {
          const k = `${c.suit}:${c.rank}`;
          if (seen.has(k)) hasPair = true;
          seen.add(k);
        }
        currentTrick = {
          leadPid: pid,
          leadSuit: effectiveSuitOf(cards[0], latestTrump),
          leadHasPair: hasPair,
          plays: [{ pid, cards: [...cards] }],
        };
      } else {
        currentTrick = {
          ...currentTrick,
          plays: [...currentTrick.plays, { pid, cards: [...cards] }],
        };
      }
      const snapshot = currentTrick;
      setTrickHistory(prev => {
        const withoutLast = prev.length > 0 && prev[prev.length - 1].leadPid === snapshot.leadPid && prev[prev.length - 1].plays.length < snapshot.plays.length
          ? prev.slice(0, -1)
          : prev;
        return [...withoutLast, snapshot];
      });
      if (trickCompleted) {
        currentTrick = null;
      }
    };

    const playCards = (update: CardsUpdate, message = "played") => {
      const dict = toCardDict(update.cards);
      const trickCompleted = update.score !== undefined;
      if (message === "played" && update.cards.length > 0) {
        recordTrickPlay(update.pid, update.cards, trickCompleted);
      }

      setPlayers(prev => {
        let winnerName = "";
        const updated = prev.map(player => {
          if (trickCompleted && player.pid === update.nextPID)
            winnerName = player.name;
          if (player.pid !== update.pid)
            return player;

          const pName = prev.find(p => p.pid === update.pid)?.name;
          addLog(`${pName} ${message} ${update.cards.map(c => c.toString()).join(", ")}`);
          const [play, hand] = partition(player.hand, card => dict.has(card.id));
          play.forEach(card => card.update(dict.get(card.id)));
          return player.update({ hand: hand, play: [...player.play, ...play] });
        });

        if (trickCompleted) {
          const completedSlots: CompletedTrickSlot[] = updated
            .filter(p => p.play.length > 0)
            .map(p => ({ pid: p.pid, name: p.name, cards: p.play.map(c => c.card()) }));
          if (completedSlots.length > 0) {
            setLastCompletedTrick(completedSlots);
          }
        }

        setBoard(prev => {
          if (update.score !== undefined)
            addLog(`${winnerName} won the trick${update.score! > prev.score
              ? ` (+${update.score! - prev.score} pts)` : ""}`);
          return prev.update({ winnerPID: update.hintPID });
        });

        return updated;
      });
    };

    const cleanupTrickAsync = async (gen: number, score?: number, activePID?: number) => {
      await new Promise(f => setTimeout(f, getTrickCleanupDelay(loadUIOptions().animationSpeed)));
      if (gen !== queueGeneration) return;

      setPlayers(prev =>
        prev.map(player => {
          player.play.forEach(card => card.reset({ turn: 0 }));
          return player.update({ play: [] });
        })
      );

      setBoard(prev => prev.update({
        activePID: activePID,
        winnerPID: -1,
        score: score,
      }));

      // Brief render frame pause so Trick N clears cleanly before any queued Trick N+1 lead renders
      await new Promise(f => setTimeout(f, 60));
    };

    const withdrawPlaying = (ignorePlayer: number | undefined = undefined) => {
      setPlayers(prevPlayers => prevPlayers.map(player => {
        if (player.pid === ignorePlayer || player.play.length === 0)
          return player;

        player.play.forEach(card =>
          card.reset({
            suit: (!match.settings.debug && player.pid !== thisPID) ? Suit.Unknown : card.suit
          }));

        return player.update({ hand: [...player.hand, ...player.play], play: [] });
      }));
    };

    socket.on("error", (obj) => {
      perfMonitor.measure("ws.error", () => {
        const update = new ErrorUpdate(obj);
        setError(new ErrorState(true, update.title, update.message));
        setPlayers(prev => prev.map(player => player.updateFocus(toCardDict(update.cards))));
      });
    });

    socket.on("leave", (obj) => {
      const update = new PlayerUpdate(obj);
      addLog(`${update.name} left the match`);
      if (update.PID === thisPID)
        navigate('/');

      setPlayers(prev => {
        const newPlayers = prev.filter(player => player.pid !== update.PID);
        const southSeat = newPlayers.findIndex(player => player.pid === thisPID);
        for (let i = 0; i < newPlayers.length; i++)
          newPlayers[i].seat = seatOf(i, southSeat, match.settings.seats);
        return newPlayers;
      });
    });

    socket.on("join", (obj) => {
      const update = new PlayerUpdate(obj);
      addLog(`${update.name} joined the match`);

      if (update.name === name && thisPID === -1) {
        thisPID = update.PID;
        setPID(update.PID);
      }

      setPlayers(prev => {
        if (prev.some(p => p.pid === update.PID)) return prev;
        const merged = [...prev, new PlayerState(update.PID, update.name, update.level, seatOf(0, 0, match.settings.seats))];
        merged.sort((a, b) => a.pid - b.pid);
        const south = merged.findIndex(p => p.pid === thisPID);
        for (let i = 0; i < merged.length; i++) {
          merged[i].seat = seatOf(i, south, match.settings.seats);
        }
        return merged;
      });
    });

    socket.on("team", (obj) => {
      const update = new TeamUpdate(obj);
      setBoard(prev => prev.update({
        kittyPID: update.kittyPID,
        defenders: update.defenders,
        calledCards: update.calledCards ?? prev.calledCards,
      }));
    });

    socket.on("start", (obj) => {
      queueGeneration += 1;
      const update = new StartUpdate(obj);
      addLog(`Level ${rankLabel(update.rank)} game started`);

      setPlayers(prev => prev.map(player => player.update({ hand: [], play: [] })));
      setTrickHistory([]);
      setLastCompletedTrick([]);
      setRoundSummary(null);
      setHintReason(null);
      setBoard(prev => {
        latestTrump = new TrumpState(update.cards, update.rank, Suit.Joker);
        return prev.update({
          deck: Array.from({ length: update.cards }, (_, i) => new CardState(prev.options, -1 - i)),
          kitty: [],
          trash: [],
          score: 0,
          trump: latestTrump,
          activePID: update.activePID,
          game: GamePhase.Draw,
        });
      });
    });

    socket.on("match", (obj) => {
      const update = new MatchUpdate(obj);
      addLog(`Match ${MatchPhase[update.phase].toLowerCase()}`);
      setBoard(prev => prev.update({ match: update.phase }));
    });

    socket.on("draw", (obj) => {
      perfMonitor.measure("ws.draw", () => {
        const update = new CardsUpdate(obj);
        setBoard(prev => {
          const deckCopy = [...prev.deck];
          const draw = deckCopy.splice(-update.cards.length, update.cards.length);
          draw.forEach((card, i) => card.update(update.cards[i]));

          setPlayers(prevPlayers => prevPlayers.map(player =>
            player.update(player.pid === update.pid ? { hand: [...player.hand, ...draw] } : undefined)
          ));

          if (update.phase === GamePhase.Kitty)
            withdrawPlaying();

          return prev.update({ deck: deckCopy, activePID: update.nextPID, game: update.phase });
        });
      });
    });

    socket.on("bid", (obj) => {
      const update = new CardsUpdate(obj);
      playGameSound("bid");
      playCards(update, "bid");
      withdrawPlaying(update.pid);
      setBoard(prev => {
        latestTrump = prev.trump.update(update.cards[0].suit);
        return prev.update({
          trump: latestTrump,
          activePID: update.nextPID ?? prev.activePID,
        });
      });
    });

    socket.on("kitty", (obj) => {
      const update = new CardsUpdate(obj);
      const kittyCards = toCardDict(update.cards);

      setPlayers(prev => prev.map(player => {
        if (player.pid !== update.pid)
          return player;

        const [kitty, hand] = partition(player.hand, card => kittyCards.has(card.id));
        kitty.forEach(card => card.update(kittyCards.get(card.id), 0));
        setBoard(prevBoard => prevBoard.update({
          kitty: kitty,
          activePID: update.nextPID ?? prevBoard.activePID,
          game: update.phase,
        }));
        return player.update({ hand: hand });
      }));
    });

    socket.on("chao_di", (obj) => {
      const update = new CardsUpdate(obj);
      setBoard(prev => {
        const swapped = [...prev.kitty];
        swapped.forEach((card, i) => card.update(update.cards[i]));
        setPlayers(prevPlayers => prevPlayers.map(player =>
          player.pid === update.pid
            ? player.update({ hand: [...player.hand, ...swapped] })
            : player
        ));
        return prev.update({ kitty: [], activePID: update.nextPID, game: update.phase });
      });
    });

    socket.on("play", (obj) => {
      const update = new CardsUpdate(obj);
      enqueuePlayAction(async (gen) => {
        playCards(update);
        playGameSound(update.score !== undefined ? "trick" : "card");

        if (update.score === undefined) {
          setBoard(prev => prev.update({ activePID: update.nextPID }));
        } else {
          await cleanupTrickAsync(gen, update.score, update.nextPID);
        }
      });
    });

    socket.on("end", (obj) => {
      const update = new EndUpdate(obj);
      enqueuePlayAction(async (gen) => {
        playCards(update.play);
        playGameSound("trick");
        await cleanupTrickAsync(gen, update.play.score);
        if (gen !== queueGeneration) return;
        await new Promise(f => setTimeout(f, 850));
        if (gen !== queueGeneration) return;

        playGameSound("roundEnd");
        const kittyCards = toCardDict(update.kitty.cards);
        const baseScore = update.play.score ?? 0;
        const finalScore = update.kitty.score ?? baseScore;
        setBoard(prev => {
          prev.kitty.forEach(card => card.update(kittyCards.get(card.id)));
          const defendersWon = prev.defenders.includes(update.kitty.nextPID!);
          setPlayers(prevPlayers => {
            const holderName =
              prevPlayers.find(p => p.pid === update.kitty.pid)?.name || "";
            const me = prevPlayers.find(p => p.pid === thisPID);
            if (me) {
              const myIsDef = prev.defenders.includes(me.pid);
              const myWon = myIsDef ? defendersWon : !defendersWon;
              const decks = Math.max(2, Math.floor((match.settings.seats + 1) / 2));
              const goal = 2 * (match.settings.pointsThreshold || 20) * decks;
              const mode: OpponentMode =
                match.settings.aiCount > 0 ? match.settings.aiDifficulty : "multiplayer";
              const trumpStr =
                prev.trump.suit === Suit.Joker || prev.trump.suit === Suit.Unknown
                  ? `NT(${rankLabel(prev.trump.rank || 2)})`
                  : `${SUIT_SYMBOL[prev.trump.suit]}${rankLabel(prev.trump.rank || 2)}`;
              recordRoundResult({
                matchId,
                mode,
                role: myIsDef ? "defender" : "attacker",
                won: myWon,
                score: finalScore,
                goal,
                kittyBonus: Math.max(0, finalScore - baseScore),
                trumpLabel: trumpStr,
                levelBefore: me.level,
                levelAfter: update.levels.get(me.pid) ?? me.level,
              });
            }
            setRoundSummary({
              defendersWon,
              baseScore,
              finalScore,
              kittyBonus: Math.max(0, finalScore - baseScore),
              kittyHolderName: holderName,
              kittyCards: update.kitty.cards,
              levelChanges: prevPlayers.map(p => ({
                pid: p.pid,
                name: p.name,
                prevLevel: p.level,
                nextLevel: update.levels.get(p.pid) ?? p.level,
                isDefender: prev.defenders.includes(p.pid),
              })),
            });
            return prevPlayers.map(player => {
              if (player.pid === update.kitty.pid) {
                addLog(`${holderName}'s kitty: ${update.kitty.cards.map(c => c.toString()).join(", ")}`);
                addLog(`${defendersWon ? "Defenders" : "Attackers"} won (score: ${finalScore})`);
              }
              return player.update({
                level: update.levels.get(player.pid),
                play: player.pid === update.kitty.pid ? prev.kitty : player.play
              });
            });
          });

          return prev.update({
            kitty: [],
            activePID: update.kitty.nextPID,
            game: GamePhase.End,
            score: finalScore,
          });
        });
      });
    });

    socket.on("sync", (obj) => {
      queueGeneration += 1;
      const viewerPid = Number(obj.viewerPid);
      thisPID = viewerPid;
      setPID(viewerPid);

      const totalSeats = obj.players.length;
      const southIndex = obj.players.findIndex((p: any) => Number(p.pid) === viewerPid);
      const makeCard = (raw: any, opts: any) =>
        new CardState(opts, Number(raw.id), raw.suit as Suit, Number(raw.rank));

      setBoard(prev => {
        const opts = prev.options;
        const hydratedPlayers: PlayerState[] = obj.players.map((p: any, idx: number) =>
          new PlayerState(
            Number(p.pid),
            p.name,
            Number(p.level),
            seatOf(idx, southIndex, totalSeats),
            (p.hand || []).map((c: any) => makeCard(c, opts)),
            (p.play || []).map((c: any) => makeCard(c, opts)),
          )
        );
        setPlayers(hydratedPlayers);

        latestTrump = new TrumpState(
          Number(obj.totalCards || 108),
          Number(obj.trumpRank || 2),
          (obj.trumpSuit || Suit.Joker) as Suit,
        );

        return prev.update({
          deck: (obj.deck || []).map((c: any) => makeCard(c, opts)),
          kitty: (obj.kitty || []).map((c: any) => makeCard(c, opts)),
          trump: latestTrump,
          score: Number(obj.score || 0),
          activePID: Number(obj.activePid ?? -1),
          kittyPID: Number(obj.kittyPid ?? -1),
          winnerPID: Number(obj.winnerPid ?? -1),
          defenders: (obj.defenders || []).map(Number),
          calledCards: obj.calledCards || [],
          game: Number(obj.gamePhase) as GamePhase,
          match: Number(obj.matchPhase) as MatchPhase,
          turnDeadline: obj.turnDeadline ?? null,
          turnTimeout: Number(obj.turnTimeout ?? 0),
        });
      });
      addLog("Synced board state");
    });

    socket.on("timer", (obj) => {
      setBoard(prev => prev.update({
        turnDeadline: obj.deadline ?? null,
        turnTimeout: Number(obj.timeout ?? prev.turnTimeout),
      }));
    });

    socket.on("chat", (obj) => {
      const senderPid = Number(obj.playerId ?? -1);
      if (senderPid < 0) return;
      const bubbleId = Date.now() + Math.random();
      const preset = String(obj.preset || "");
      const text = String(obj.text || "");
      if (!preset && !text) return;
      setChatBubbles(prev => ({
        ...prev,
        [senderPid]: { id: bubbleId, preset, text },
      }));
      playGameSound("card");
      if (chatTimersRef.current[senderPid]) {
        window.clearTimeout(chatTimersRef.current[senderPid]);
      }
      chatTimersRef.current[senderPid] = window.setTimeout(() => {
        setChatBubbles(prev => {
          if (prev[senderPid]?.id !== bubbleId) return prev;
          const next = { ...prev };
          delete next[senderPid];
          return next;
        });
      }, 4000);
    });

    socket.emit("join", new JoinEvent(Number(matchId), name));

    return () => {
      queueGeneration += 1;
      ["chat", "timer", "sync", "end", "play", "chao_di", "kitty", "bid", "draw", "match", "start", "join", "leave", "error"]
        .forEach(ev => socket.off(ev));
    };
  }, [socket, name, matchId, match, navigate]);

  const controlledPid = match.settings.debug && board.activePID >= 0 ? board.activePID : PID;
  const selfPlayer = players.find(p => p.pid === controlledPid) || players.find(p => p.pid === PID);
  const pickedCards = useMemo(
    () => selfPlayer?.hand.filter(c => c.next.picked) ?? [],
    [selfPlayer]
  );
  const isMyTurn = board.activePID === selfPlayer?.pid;
  const isMobile = viewport.width < 768;

  // Spatial seating relative to selfPlayer (South):
  // Counter-clockwise order: +1 = Right (下家), opposite = Across (对家), -1 = Left (上家)
  type CompassPos = "across" | "left" | "right" | "self";
  const seatBuckets = useMemo(() => {
    const across: PlayerState[] = [];
    const left: PlayerState[] = [];
    const right: PlayerState[] = [];
    const posByPid = new Map<number, CompassPos>();

    const ordered = [...players].sort((a, b) => a.pid - b.pid);
    const n = ordered.length;
    const selfIdx = selfPlayer ? ordered.findIndex(p => p.pid === selfPlayer.pid) : 0;
    if (selfPlayer) posByPid.set(selfPlayer.pid, "self");

    if (n > 1 && selfIdx >= 0) {
      const sideCount = n <= 4 ? 1 : Math.max(1, Math.floor((n - 1) / 3));
      for (let offset = 1; offset < n; offset++) {
        const p = ordered[(selfIdx + offset) % n];
        if (offset <= sideCount) {
          right.push(p);
          posByPid.set(p.pid, "right");
        } else if (offset >= n - sideCount) {
          left.unshift(p);
          posByPid.set(p.pid, "left");
        } else {
          across.unshift(p);
          posByPid.set(p.pid, "across");
        }
      }
    }
    return { across, left, right, posByPid };
  }, [players, selfPlayer]);

  const isConfirmedTeammate = useCallback((p: PlayerState): boolean => {
    if (!selfPlayer || p.pid === selfPlayer.pid || board.match < MatchPhase.Started) return false;
    const selfIsDef = board.defenders.includes(selfPlayer.pid);
    const pIsDef = board.defenders.includes(p.pid);
    if (!match.settings.fluidPartnerships) {
      return selfIsDef === pIsDef;
    }
    if (selfIsDef && pIsDef) return true;
    const allFound = board.calledCards.length > 0 && board.calledCards.every(c => c.found);
    return allFound && selfIsDef === pIsDef;
  }, [selfPlayer, board.match, board.defenders, board.calledCards, match.settings.fluidPartnerships]);

  const confirmedTeammates = players.filter(p => isConfirmedTeammate(p));
  const kittyPlayer = players.find(p => p.pid === board.kittyPID);
  const autoSuggestedTurnRef = useRef<string>("");

  const clearSelection = useCallback(() => {
    setHintReason(null);
    setPlayers(prev => prev.map(p => p.update({
      hand: p.hand.map(c => c.reset({ picked: false }))
    })));
  }, []);

  class Control implements IControl {
    private pid = () => controlledPid;
    private picked = () => players.find(p => p.pid === this.pid())?.hand
      ?.filter(c => c.next.picked)?.map(c => c.card()) ?? [];

    bid = () => socket?.emit("bid", new CardsEvent(matchId, this.pid(), this.picked()));
    draw = () => socket?.emit("draw", new PlayerEvent(matchId, this.pid()));
    hide = () => socket?.emit("kitty", new CardsEvent(matchId, this.pid(), this.picked()));
    leave = () => socket?.emit("leave", new PlayerEvent(matchId, this.pid()));
    pause = () => socket?.emit("pause", new PlayerEvent(matchId, this.pid()));
    resume = () => socket?.emit("resume", new PlayerEvent(matchId, this.pid()));
    addAi = () => socket?.emit("add_ai", { matchId });
    next = () => {
      setBoard(prev => prev.update({ game: GamePhase.Waiting }));
      socket?.emit("next", new PlayerEvent(matchId, this.pid()));
    };
    pick = (picked: CardState) => {
      if (error.show) setError(new ErrorState());
      setHintReason(null);
      setPlayers(prev => prev.map(player => player.update({
        hand: player.hand.map(card => card.reset({
          picked: (card.id === picked.id && (match.settings.debug || player.pid === PID)) !== card.next.picked
        }))
      })));
    };
    play = () => {
      setPlayers(prev => prev.map(player => player.updateFocus()));
      socket?.emit("play", new CardsEvent(matchId, this.pid(), this.picked()));
    };
  }
  const control = new Control();
  board.control = control;

  const copyInviteLink = () => {
    const base = getBasePath();
    const url = `${window.location.origin}${base}/joinMatch?match_id=${matchId}`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2000);
  };

  const fillWithAi = () => {
    const needed = Math.max(0, match.settings.seats - players.length);
    for (let i = 0; i < needed; i++) {
      control.addAi();
    }
  };

  const animDuration = getAnimationDuration(uiOptions.animationSpeed);
  const fourColorDeck = uiOptions.deckStyle === "high-contrast";

  const decksCount = Math.max(2, Math.floor((match.settings.seats + 1) / 2));
  const attackerGoal = 2 * (match.settings.pointsThreshold || 20) * decksCount;
  const scorePct = Math.min(100, Math.round((board.score / Math.max(attackerGoal, 1)) * 100));

  const kittySize = match.settings.seats === 6 ? 6 : 8;
  const phaseLabel =
    board.match === MatchPhase.Created ? tr("lobby") :
    board.match === MatchPhase.Paused ? tr("paused") :
    board.match === MatchPhase.Ended ? tr("matchOver") :
    board.game === GamePhase.Draw ? (board.deck.length <= kittySize ? tr("bidOrKitty") : tr("drawing")) :
    board.game === GamePhase.Kitty ? `${tr("hideKitty")} (${kittySize})` :
    board.game === GamePhase.Play ? tr("playing") :
    board.game === GamePhase.End ? tr("roundComplete") : tr("waiting");

  const trumpLabel =
    board.trump.suit === Suit.Joker || board.trump.suit === Suit.Unknown
      ? `${tr("noTrump")} (${rankLabel(board.trump.rank || 2)})`
      : `${SUIT_SYMBOL[board.trump.suit]}${rankLabel(board.trump.rank || 2)}`;

  // Dynamically scale played trick cards from real measured chrome heights so a full 4-player compass (2 rows) NEVER clips or overlaps
  const desktopSizeScale =
    uiOptions.cardSize === "xlarge" ? 1.12 : uiOptions.cardSize === "normal" ? 0.9 : 1.0;
  const estDesktopChrome = Math.round(
    (viewport.height >= 900 ? 410 : 372) * (desktopSizeScale > 1 ? 1.04 : 1)
  );
  const trickCardH = isMobile
    ? Math.min(72, Math.max(48, Math.floor((Math.max(120, viewport.height - 448) - 6) / 2) - 26))
    : Math.min(
        Math.round(168 * desktopSizeScale),
        Math.max(
          64,
          Math.floor((Math.max(140, viewport.height - estDesktopChrome) - 8) / 2) - 28
        )
      );
  const trickCardW = Math.round(trickCardH / 1.4);

  const handleQuickPlay = useCallback((card: CardState) => {
    if (!selfPlayer || !socket || board.match !== MatchPhase.Started) return;
    if (board.game !== GamePhase.Play || !isMyTurn) return;

    const activePlays = players.filter(p => p.play.length > 0);
    const ledCount = activePlays.length > 0 ? activePlays[0].play.length : 1;

    let cardsToSend: Card[] = [];
    if (ledCount <= 1) {
      cardsToSend = [card.card()];
    } else if (ledCount === 2) {
      const twin = selfPlayer.hand.find(
        c => c.id !== card.id && c.suit === card.suit && c.rank === card.rank
      );
      if (twin) {
        cardsToSend = [card.card(), twin.card()];
      }
    }

    if (cardsToSend.length > 0) {
      setHintReason(null);
      setKbFocusedCardId(null);
      setPlayers(prev => prev.map(player => player.updateFocus()));
      socket.emit("play", new CardsEvent(matchId, controlledPid, cardsToSend));
    }
  }, [selfPlayer, socket, board.match, board.game, isMyTurn, players, matchId, controlledPid]);

  const handleDropPlay = (draggedCard: CardState) => {
    if (!selfPlayer) return;
    const currentPicked = selfPlayer.hand.filter(c => c.next.picked).map(c => c.card());
    const includesDragged = currentPicked.some(c => c.id === draggedCard.id);
    const cardsToSend = includesDragged ? currentPicked : [...currentPicked, draggedCard.card()];

    if (board.match === MatchPhase.Started && board.game === GamePhase.Play && isMyTurn) {
      setPlayers(prev => prev.map(player => player.updateFocus()));
      socket?.emit("play", new CardsEvent(matchId, controlledPid, cardsToSend));
    } else if (board.match === MatchPhase.Started && board.game === GamePhase.Draw) {
      socket?.emit("bid", new CardsEvent(matchId, controlledPid, cardsToSend));
    } else if (
      board.match === MatchPhase.Started &&
      board.game === GamePhase.Kitty &&
      isMyTurn &&
      cardsToSend.length === kittySize
    ) {
      socket?.emit("kitty", new CardsEvent(matchId, controlledPid, cardsToSend));
    }
  };

  const cardCountingEnabled = hasAnyCardCounting(match.settings.cardCounting);
  const counterSummary = useMemo(() => {
    if (!cardCountingEnabled || !selfPlayer) return null;
    return computeCardCounter(
      trickHistory,
      board.trump,
      decksCount,
      players.map(p => p.pid),
      selfPlayer.pid,
      selfPlayer.hand.map(c => c.card())
    );
  }, [cardCountingEnabled, trickHistory, board.trump, decksCount, players, selfPlayer]);

  const canDragPlay =
    board.match === MatchPhase.Started &&
    ((board.game === GamePhase.Play && isMyTurn) ||
      board.game === GamePhase.Draw ||
      (board.game === GamePhase.Kitty && isMyTurn));

  // Compute and apply a Shengji-legal hint (used by both Auto-Hint and manual Hint button)
  const applyHint = useCallback((): boolean => {
    if (board.match !== MatchPhase.Started || !selfPlayer || selfPlayer.hand.length === 0) {
      return false;
    }
    const handCards = selfPlayer.hand.map(c => c.card());
    let result: { cardIds: number[]; reasonKey: HintReasonKey } | null = null;

    if (board.game === GamePhase.Draw) {
      result = suggestBidWithReason(handCards, board.trump);
    } else if (board.game === GamePhase.Kitty && isMyTurn) {
      result = suggestKittyWithReason(handCards, board.trump, kittySize);
    } else if (board.game === GamePhase.Play && isMyTurn) {
      const activePlays = players.filter(p => p.play.length > 0);
      const latestTrick = trickHistory.length > 0 ? trickHistory[trickHistory.length - 1] : null;
      const isOngoingTrick =
        latestTrick && activePlays.length > 0 && latestTrick.plays.length === activePlays.length;
      const leadCards = isOngoingTrick
        ? latestTrick.plays[0].cards
        : activePlays.length > 0
        ? activePlays[0].play.map(c => c.card())
        : [];
      const winnerPlayer = players.find(p => p.pid === board.winnerPID);
      const winningCards = winnerPlayer ? winnerPlayer.play.map(c => c.card()) : leadCards;
      const trickPoints = activePlays.reduce(
        (sum, p) =>
          sum +
          p.play.reduce((s, c) => s + (c.suit !== Suit.Joker ? (c.rank === 5 ? 5 : c.rank === 10 || c.rank === 13 ? 10 : 0) : 0), 0),
        0
      );
      const teammateWinning = Boolean(winnerPlayer && isConfirmedTeammate(winnerPlayer));
      result = suggestPlayWithReason({
        hand: handCards,
        trump: board.trump,
        leadCards,
        winningCards,
        trickPoints,
        teammateWinning,
      });
    }

    if (result && result.cardIds.length > 0) {
      const pickSet = new Set(result.cardIds);
      setHintReason(result.reasonKey);
      setPlayers(prev =>
        prev.map(p =>
          p.pid !== selfPlayer.pid
            ? p
            : p.update({
                hand: p.hand.map(c => c.reset({ picked: pickSet.has(c.id) })),
              })
        )
      );
      return true;
    }
    return false;
  }, [
    board.match,
    board.game,
    board.trump,
    board.winnerPID,
    isMyTurn,
    selfPlayer,
    players,
    trickHistory,
    kittySize,
    isConfirmedTeammate,
  ]);

  // Auto-Hint: automatically pre-select suggested cards when enabled in UI Options
  const playersPlaySignature = players.map(p => `${p.pid}:${p.play.length}`).join(",");
  useEffect(() => {
    if (!uiOptions.autoSuggestPlay) {
      autoSuggestedTurnRef.current = "";
      return;
    }
    if (board.match !== MatchPhase.Started || !selfPlayer || selfPlayer.hand.length === 0) {
      return;
    }
    const eligibleDrawBid =
      board.game === GamePhase.Draw &&
      (board.trump.suit === Suit.Joker || board.trump.suit === Suit.Unknown);
    const eligiblePlayOrKitty =
      isMyTurn && (board.game === GamePhase.Play || board.game === GamePhase.Kitty);
    if (!eligibleDrawBid && !eligiblePlayOrKitty) {
      setHintReason(null);
      return;
    }
    const turnKey = `${board.game}:${selfPlayer.pid}:${selfPlayer.hand.length}:${playersPlaySignature}:${board.winnerPID}:${board.trump.suit}`;
    if (autoSuggestedTurnRef.current === turnKey) {
      return;
    }
    autoSuggestedTurnRef.current = turnKey;
    applyHint();
  }, [
    uiOptions.autoSuggestPlay,
    board.match,
    board.game,
    board.trump.suit,
    board.winnerPID,
    isMyTurn,
    selfPlayer,
    playersPlaySignature,
    applyHint,
  ]);

  // Subtle turn chime when it becomes your turn to play
  const prevTurnRef = useRef(false);
  useEffect(() => {
    const activeTurn =
      board.match === MatchPhase.Started &&
      (board.game === GamePhase.Play || board.game === GamePhase.Kitty) &&
      isMyTurn;
    if (activeTurn && !prevTurnRef.current) {
      playGameSound("turn");
    }
    prevTurnRef.current = activeTurn;
  }, [board.match, board.game, isMyTurn]);

  // Fast laptop keyboard shortcuts:
  // Enter = play selected cards, Space = hint/select suggested, Esc = clear/close, Left/Right/Up = navigate & pick
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const activeEl = document.activeElement as HTMLElement | null;
      const tag = activeEl?.tagName || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.key === "Escape") {
        if (showChatPopover) { setShowChatPopover(false); return; }
        if (showKittyModal) { setShowKittyModal(false); return; }
        if (showLogsModal) { setShowLogsModal(false); return; }
        if (showOptionsModal) { setShowOptionsModal(false); return; }
        if (showCounterModal) { setShowCounterModal(false); return; }
        if (showLastTrickModal) { setShowLastTrickModal(false); return; }
        if (showHelpModal) { setShowHelpModal(false); return; }
        if (showStatsModal) { setShowStatsModal(false); return; }
        setKbFocusedCardId(null);
        clearSelection();
        return;
      }

      if (
        showChatPopover ||
        showKittyModal ||
        showLogsModal ||
        showOptionsModal ||
        showCounterModal ||
        showLastTrickModal ||
        showHelpModal ||
        showStatsModal
      ) {
        return;
      }

      if (board.match !== MatchPhase.Started) return;

      if (e.key === " " || e.code === "Space") {
        if (
          (board.game === GamePhase.Play && isMyTurn) ||
          (board.game === GamePhase.Kitty && isMyTurn) ||
          board.game === GamePhase.Draw
        ) {
          e.preventDefault();
          applyHint();
        }
        return;
      }

      if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && selfPlayer && selfPlayer.hand.length > 0) {
        e.preventDefault();
        const sorted = [...selfPlayer.hand].sort((a, b) => board.trump.orderOf(a) - board.trump.orderOf(b));
        const curIdx = sorted.findIndex(c => c.id === kbFocusedCardId);
        const nextIdx =
          curIdx < 0
            ? e.key === "ArrowRight" ? 0 : sorted.length - 1
            : (curIdx + (e.key === "ArrowRight" ? 1 : -1) + sorted.length) % sorted.length;
        setKbFocusedCardId(sorted[nextIdx].id);
        return;
      }

      if ((e.key === "ArrowUp" || e.key === "ArrowDown") && kbFocusedCardId !== null && selfPlayer) {
        e.preventDefault();
        const target = selfPlayer.hand.find(c => c.id === kbFocusedCardId);
        if (target) {
          setHintReason(null);
          setPlayers(prev => prev.map(player =>
            player.pid !== selfPlayer.pid
              ? player
              : player.update({
                  hand: player.hand.map(card =>
                    card.id === target.id ? card.reset({ picked: !card.next.picked }) : card
                  ),
                })
          ));
        }
        return;
      }

      if (e.key !== "Enter") return;
      // Allow Enter from body or focused card buttons (prevent card button click from toggling selection!)
      const isCardBtn = Boolean(activeEl?.classList?.contains("sj-card-btn"));
      if (tag === "BUTTON" && !isCardBtn) return;

      if (board.game === GamePhase.Play && isMyTurn && pickedCards.length > 0) {
        e.preventDefault();
        setKbFocusedCardId(null);
        setPlayers(prev => prev.map(player => player.updateFocus()));
        socket?.emit("play", new CardsEvent(matchId, controlledPid, pickedCards.map(c => c.card())));
      } else if (board.game === GamePhase.Kitty && isMyTurn && pickedCards.length === kittySize) {
        e.preventDefault();
        setKbFocusedCardId(null);
        socket?.emit("kitty", new CardsEvent(matchId, controlledPid, pickedCards.map(c => c.card())));
      } else if (board.game === GamePhase.Draw && pickedCards.length > 0) {
        e.preventDefault();
        socket?.emit("bid", new CardsEvent(matchId, controlledPid, pickedCards.map(c => c.card())));
      } else if (board.game === GamePhase.End) {
        e.preventDefault();
        setRoundSummary(null);
        setBoard(prev => prev.update({ game: GamePhase.Waiting }));
        socket?.emit("next", new PlayerEvent(matchId, controlledPid));
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    board.match,
    board.game,
    board.trump,
    isMyTurn,
    pickedCards,
    kittySize,
    socket,
    matchId,
    controlledPid,
    selfPlayer,
    kbFocusedCardId,
    applyHint,
    clearSelection,
    showChatPopover,
    showKittyModal,
    showLogsModal,
    showOptionsModal,
    showCounterModal,
    showLastTrickModal,
    showHelpModal,
    showStatsModal,
  ]);

  if (!socket) {
    return (
      <div className="sj-table" style={{ alignItems: "center", justifyContent: "center" }}>
        <h2>{tr("connecting")} #{matchId}...</h2>
      </div>
    );
  }

  const sendQuickChat = (preset = "", text = "") => {
    if (!socket || !selfPlayer) return;
    const trimmed = text.trim();
    if (!preset && !trimmed) return;
    socket.emit("chat", {
      matchId,
      playerId: selfPlayer.pid,
      senderName: selfPlayer.name,
      preset,
      text: trimmed,
    });
    setChatInput("");
    setShowChatPopover(false);
  };

  const renderBubbleText = (bubble: ChatBubble) =>
    bubble.preset ? tr(bubble.preset) : bubble.text;

  const renderSeatBadge = (p: PlayerState, pos: "across" | "left" | "right") => {
    const isDef = board.defenders.includes(p.pid);
    const isKitty = board.kittyPID === p.pid;
    const isActive = board.activePID === p.pid && board.match === MatchPhase.Started;
    const isWin = board.winnerPID === p.pid;
    const isMate = isConfirmedTeammate(p);
    const posLabel =
      pos === "across" ? tr("seatAcross") : pos === "left" ? tr("seatLeft") : tr("seatRight");
    const voidSuits =
      match.settings.cardCounting.voidSuits && counterSummary
        ? counterSummary.voidSuitsByPlayer[p.pid] || []
        : [];
    const voidSymbol = (s: string) =>
      s === "TRUMP" ? tr("trumpBadgeChar") : SUIT_SYMBOL[s] || s;

    return (
      <div
        key={p.pid}
        data-testid={`seat-${pos}-${p.pid}`}
        className={`sj-seat-badge ${isMate ? "teammate" : ""} ${isActive ? "active" : ""} ${isWin ? "winner" : ""}`}
      >
        {chatBubbles[p.pid] && (
          <div className={`sj-chat-bubble pos-${pos}`} data-testid={`chat-bubble-${p.pid}`}>
            {renderBubbleText(chatBubbles[p.pid])}
          </div>
        )}
        <div className="sj-seat-row">
          <span className="sj-seat-pos">{posLabel}</span>
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            {isKitty && board.match >= MatchPhase.Started && (
              <span className="sj-kitty-pill" data-testid="kitty-holder-badge">
                🐱 {tr("kitty")}
              </span>
            )}
            {isMate ? (
              <span className="sj-teammate-pill" data-testid="teammate-badge">
                🤝 {tr("teammate")}
              </span>
            ) : (
              !isKitty && <span style={{ fontSize: "0.72rem", opacity: 0.85 }}>{tr("lv")}{rankLabel(p.level)}</span>
            )}
          </div>
        </div>
        <div className="sj-seat-row">
          <span className="sj-seat-name">
            {isWin ? "🏆 " : ""}{p.name}
          </span>
          {isMobile ? (
            <span style={{ fontSize: "0.68rem", opacity: 0.9, whiteSpace: "nowrap" }}>
              {board.match >= MatchPhase.Started
                ? `${isDef ? `🛡️${tr("defenderShort")}` : `🗡️${tr("attackerShort")}`} `
                : ""}
              🃏{p.hand.length}
            </span>
          ) : (
            (isMate || isKitty) && <span style={{ fontSize: "0.72rem", opacity: 0.85 }}>{tr("lv")}{rankLabel(p.level)}</span>
          )}
        </div>
        {!isMobile && (
          <div className="sj-seat-row" style={{ opacity: 0.88 }}>
            <span>
              {board.match >= MatchPhase.Started
                ? `${isDef ? `🛡️${tr("defenderShort")}` : `🗡️${tr("attackerShort")}`}`
                : tr("ready")}
            </span>
            <span>🃏{p.hand.length}</span>
          </div>
        )}
        {voidSuits.length > 0 && (
          <div className="sj-void-row" data-testid={`seat-voids-${p.pid}`} title={tr("voidIn")}>
            {voidSuits.map(s => (
              <span key={s} className="sj-void-chip">
                {voidSymbol(s)}
              </span>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderTrickSlot = (p: PlayerState) => {
    const pos = seatBuckets.posByPid.get(p.pid) || "across";
    const isMate = isConfirmedTeammate(p);
    return (
      <div
        key={p.pid}
        className={`sj-trick-slot sj-trick-pos-${pos} ${isMate ? "teammate" : ""} ${board.winnerPID === p.pid ? "winning" : ""}`}
      >
        <span className="sj-trick-label">
          {board.winnerPID === p.pid ? "🏆 " : ""}
          {isMate ? "🤝 " : ""}
          {p.name}
        </span>
        <div className="sj-trick-cards">
          {p.play.map((card, i) => (
            <PlayingCard
              key={card.id}
              suit={card.suit}
              rank={card.rank}
              width={trickCardW}
              height={trickCardH}
              isTrump={board.trump.isTrump(card)}
              trumpBadgeChar={tr("trumpBadgeChar")}
              fourColor={fourColorDeck}
              backStyle={uiOptions.cardBack}
              lang={lang}
              className="sj-card-img"
              style={{
                marginLeft: i === 0 ? 0 : -Math.round(trickCardW * (isMobile ? 0.54 : 0.44)),
              }}
            />
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="sj-table">
      {/* Top Status HUD */}
      <header className="sj-hud">
        <div className="sj-hud-group">
          <span className="sj-pill">#{matchId} · {phaseLabel}</span>
          {board.match >= MatchPhase.Started && (
            <>
              <span className="sj-pill sj-pill-accent" data-testid="trump-badge">
                {tr("trump")}: {trumpLabel}
              </span>
              <span className="sj-pill sj-score-pill" data-testid="score-badge">
                <span>{tr("score")}: {board.score}/{attackerGoal}</span>
                <span className="sj-score-track" aria-hidden="true">
                  <span className="sj-score-fill" style={{ width: `${scorePct}%` }} />
                </span>
              </span>
              {kittyPlayer && !isMobile && (
                <span className="sj-kitty-pill" data-testid="hud-kitty-holder">
                  🐱 {tr("kitty")}: {kittyPlayer.name}
                </span>
              )}
              {!isMobile && match.settings.aiCount > 0 && (
                <span className="sj-pill" data-testid="hud-ai-difficulty">
                  🤖{" "}
                  {match.settings.aiDifficulty === "easy"
                    ? tr("aiEasyShort")
                    : match.settings.aiDifficulty === "hard"
                    ? tr("aiHardShort")
                    : tr("aiMediumShort")}
                </span>
              )}
              {cardCountingEnabled && counterSummary && (
                <button
                  type="button"
                  className="sj-pill"
                  data-testid="hud-trump-points"
                  onClick={() => setShowCounterModal(true)}
                  style={{ cursor: "pointer" }}
                  title={tr("counterTitle")}
                >
                  🧮 {tr("trumpsLeftShort")}:{counterSummary.remainingTrumpsOutside} · {tr("ptsLeftShort")}:{counterSummary.remainingPointsUnplayed}
                </button>
              )}
              {board.deck.length > 0 && (
                <span className="sj-pill">{tr("deck")}: {board.deck.length}</span>
              )}
              {secondsLeft !== null && (
                <span className={`sj-pill ${secondsLeft <= 5 ? "sj-pill-accent" : ""}`}>
                  ⏱ {secondsLeft}s
                </span>
              )}
            </>
          )}
        </div>

        <div className="sj-hud-group">
          <button
            type="button"
            className="sj-icon-btn"
            onClick={toggleLanguage}
            data-testid="match-lang-toggle"
          >
            {lang === "en" ? "中文" : "EN"}
          </button>
          <button type="button" className="sj-icon-btn" onClick={copyInviteLink}>
            {copiedInvite ? tr("copied") : tr("share")}
          </button>
          {board.kitty.length > 0 && (
            <button type="button" className="sj-icon-btn" onClick={() => setShowKittyModal(true)}>
              {tr("kitty")} ({board.kitty.length})
            </button>
          )}
          {lastCompletedTrick.length > 0 && (
            <button type="button" className="sj-icon-btn" onClick={() => setShowLastTrickModal(true)}>
              {tr("lastTrick")}
            </button>
          )}
          {match.settings.logs && (
            <button type="button" className="sj-icon-btn" onClick={() => setShowLogsModal(true)}>
              {tr("logs")}
            </button>
          )}
          {cardCountingEnabled && board.match >= MatchPhase.Started && !counterSummary && (
            <button type="button" className="sj-icon-btn" onClick={() => setShowCounterModal(true)}>
              🧮 {!isMobile ? tr("counter") : ""}
            </button>
          )}
          {board.match === MatchPhase.Started && (
            <button type="button" className="sj-icon-btn" onClick={control.pause}>
              {isMobile ? "⏸" : tr("pause")}
            </button>
          )}
          {board.match === MatchPhase.Paused && (
            <button type="button" className="sj-icon-btn" onClick={control.resume}>
              {tr("resume")}
            </button>
          )}
          {board.match >= MatchPhase.Started && (
            <button
              type="button"
              className={`sj-icon-btn ${uiOptions.autoSuggestPlay ? "active" : ""}`}
              data-testid="auto-suggest-toggle"
              aria-pressed={uiOptions.autoSuggestPlay}
              onClick={() => setUiOptions({ ...uiOptions, autoSuggestPlay: !uiOptions.autoSuggestPlay })}
              title={uiOptions.autoSuggestPlay ? tr("autoSuggestOn") : tr("autoSuggestShort")}
            >
              💡 {!isMobile ? tr("autoSuggestShort") : ""}
            </button>
          )}
          <button
            type="button"
            className={`sj-icon-btn ${showChatPopover ? "active" : ""}`}
            data-testid="chat-toggle"
            aria-label={tr("quickChat")}
            onClick={() => setShowChatPopover(prev => !prev)}
            title={tr("quickChat")}
          >
            💬
          </button>
          <button
            type="button"
            className="sj-icon-btn"
            data-testid="sound-toggle"
            aria-label={tr("soundEffects")}
            aria-pressed={uiOptions.soundEnabled}
            onClick={() => setUiOptions({ ...uiOptions, soundEnabled: !uiOptions.soundEnabled })}
            title={tr("soundEffects")}
          >
            {uiOptions.soundEnabled ? "🔊" : "🔇"}
          </button>
          {!isMobile && (
            <button
              type="button"
              className="sj-icon-btn"
              data-testid="match-stats-btn"
              aria-label={tr("statsBtn")}
              onClick={() => setShowStatsModal(true)}
              title={tr("statsTitle")}
            >
              📊
            </button>
          )}
          <button type="button" className="sj-icon-btn" onClick={() => setShowOptionsModal(true)} aria-label={tr("options")}>
            ⚙
          </button>
          <button type="button" className="sj-icon-btn" onClick={() => setShowHelpModal(true)} aria-label={tr("tutorial")}>
            ?
          </button>
        </div>
      </header>

      {/* Spatial Compass Table Arena (Across top, Left/Right flanks, Trick center) */}
      <main className="sj-arena">
        {dragPlayActive && canDragPlay && (
          <div
            data-testid="drop-play-zone"
            style={{
              position: "absolute",
              inset: 10,
              borderRadius: 14,
              border: "3px dashed var(--sj-accent)",
              background: "rgba(245, 185, 66, 0.14)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              pointerEvents: "none",
              zIndex: 25,
              fontSize: "1.05rem",
              fontWeight: 800,
              color: "var(--sj-accent)",
            }}
          >
            {board.game === GamePhase.Draw
              ? tr("releaseBid")
              : board.game === GamePhase.Kitty
              ? tr("releaseKitty")
              : tr("releasePlay")}
          </div>
        )}
        {board.match === MatchPhase.Created ? (
          <div className="sj-lobby-card" style={{ margin: "auto" }}>
            <h2>{tr("matchLobby")} #{matchId}</h2>
            <p>
              {tr("waitingForPlayers")} ({players.length} / {match.settings.seats})
            </p>
            <ul style={{ listStyle: "none", padding: 0, margin: "10px 0" }}>
              {players.map(p => (
                <li key={p.pid} style={{ padding: "3px 0", fontWeight: 600 }}>
                  • {p.name} {p.pid === PID ? tr("youTag") : ""}
                </li>
              ))}
            </ul>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
              <button type="button" className="sj-action-btn" onClick={control.addAi}>
                {tr("addAi")}
              </button>
              <button type="button" className="sj-action-btn accent" onClick={fillWithAi}>
                {tr("fillAi")}
              </button>
              <button type="button" className="sj-action-btn secondary" onClick={copyInviteLink}>
                {copiedInvite ? tr("copied") : tr("copyInvite")}
              </button>
              <button type="button" className="sj-action-btn danger" onClick={control.leave}>
                {tr("leave")}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Top: Across (对家) Seat(s) */}
            {seatBuckets.across.length > 0 && (
              <div className="sj-seat-across-row" aria-label="Across">
                {seatBuckets.across.map(p => renderSeatBadge(p, "across"))}
              </div>
            )}

            {/* Middle: Left (上家) | Center Trick & Deck | Right (下家) */}
            <div className="sj-arena-middle">
              <div className="sj-side-col left" aria-label="Left">
                {seatBuckets.left.map(p => renderSeatBadge(p, "left"))}
              </div>

              <div className="sj-center-felt">
                {board.calledCards.length > 0 && (
                  <div className="sj-pill sj-pill-accent">
                    {tr("partnerCard")}:{" "}
                    {board.calledCards
                      .map(c => `${SUIT_SYMBOL[c.suit] || c.suit}${rankLabel(c.rank)} (#${c.occurrence}${c.found ? " ✓" : ""})`)
                      .join(", ")}
                  </div>
                )}

                {board.game === GamePhase.Draw && board.deck.length > 0 && (
                  <div className="sj-deck-area">
                    <div
                      className="sj-deck-stack"
                      style={{ cursor: isMyTurn ? "pointer" : "default" }}
                      onClick={() => { if (isMyTurn) control.draw(); }}
                      role="button"
                      tabIndex={isMyTurn ? 0 : -1}
                      onKeyDown={(e) => { if (isMyTurn && (e.key === "Enter" || e.key === " ")) control.draw(); }}
                      data-testid="deck-pile"
                    >
                      <PlayingCard
                        suit={Suit.Unknown}
                        rank={0}
                        width={trickCardW}
                        height={trickCardH}
                        faceDown
                        backStyle={uiOptions.cardBack}
                        lang={lang}
                        className="sj-card-img"
                      />
                      <span className={`sj-pill ${isMyTurn ? "sj-pill-accent" : ""}`}>
                        {board.deck.length <= kittySize
                          ? isMyTurn
                            ? `${tr("tapClaimKitty")} (${board.deck.length})`
                            : `${tr("waitingClaimKitty")} ${kittyPlayer?.name || ""} ${tr("toClaimKitty")} (${board.deck.length})`
                          : `${tr("tapDrawCard")} (${board.deck.length})`}
                      </span>
                    </div>
                  </div>
                )}

                {board.game === GamePhase.Draw && board.deck.length <= kittySize && !isMobile && (
                  <div className="sj-pill" style={{ opacity: 0.9, whiteSpace: "normal", textAlign: "center" }}>
                    {tr("bidWindowHint")}
                  </div>
                )}

                {board.game === GamePhase.Kitty && isMyTurn && (
                  <div className="sj-pill sj-pill-accent">
                    {tr("kittyHint")} ({pickedCards.length}/{kittySize})
                  </div>
                )}

                {/* Played cards positioned spatially (Across top, Left/Right flanks, Self bottom) */}
                {players.some(p => p.play.length > 0) && (
                  <div className={players.length <= 4 ? "sj-trick-compass" : "sj-trick-grid"}>
                    {players.filter(p => p.play.length > 0).map(p => renderTrickSlot(p))}
                  </div>
                )}
              </div>

              <div className="sj-side-col right" aria-label="Right">
                {seatBuckets.right.map(p => renderSeatBadge(p, "right"))}
              </div>
            </div>
          </>
        )}
      </main>

      {/* Player Hand & Bottom Controls */}
      {selfPlayer && (
        <section className="sj-hand-shell" style={{ position: "relative" }}>
          {chatBubbles[selfPlayer.pid] && (
            <div className="sj-chat-bubble pos-self" data-testid={`chat-bubble-${selfPlayer.pid}`}>
              {renderBubbleText(chatBubbles[selfPlayer.pid])}
            </div>
          )}
          <div className="sj-self-bar">
            <div className="sj-hud-group" style={{ flexWrap: "nowrap", overflow: "hidden" }}>
              <strong style={{ whiteSpace: "nowrap" }}>
                {selfPlayer.name} {match.settings.debug ? tr("controllingTag") : ""}
              </strong>
              {board.match >= MatchPhase.Started && (
                <>
                  <span className="sj-pill">
                    {board.defenders.includes(selfPlayer.pid) ? `🛡️ ${tr("defender")}` : `🗡️ ${tr("attacker")}`}
                  </span>
                  {board.kittyPID === selfPlayer.pid && (
                    <span className="sj-kitty-pill" data-testid="kitty-holder-badge">
                      🐱 {tr("kitty")}
                    </span>
                  )}
                  <span className="sj-pill">{tr("lv")}{rankLabel(selfPlayer.level)}</span>
                  {confirmedTeammates.length > 0 && !isMobile && (
                    <span className="sj-teammate-pill">
                      🤝 {tr("teammate")}: {confirmedTeammates.map(m => m.name).join(", ")}
                    </span>
                  )}
                </>
              )}
              {isMyTurn && board.match === MatchPhase.Started && (
                <span className="sj-pill sj-pill-turn" data-testid="your-turn-badge">
                  {tr("yourTurn")}
                </span>
              )}
            </div>
            <div className="sj-hud-group" style={{ flexWrap: "nowrap" }}>
              {hintReason && pickedCards.length > 0 && (
                <span className="sj-kitty-pill" data-testid="hint-reason-pill">
                  💡 {tr(`hint_${hintReason}`)}
                </span>
              )}
              {pickedCards.length > 0 && !isMobile && (
                <span className="sj-pill sj-pill-accent">
                  {tr("selected")} ({pickedCards.length}): {pickedCards.map(c => formatCardLabel(c.card(), lang)).join(" ")}
                </span>
              )}
              <span className="sj-pill">{tr("hand")}: {selfPlayer.hand.length}</span>
            </div>
          </div>

          {selfPlayer.hand.length > 0 && (
            <ResponsiveHand
              cards={selfPlayer.hand}
              trump={board.trump}
              viewportWidth={viewport.width}
              viewportHeight={viewport.height}
              onPick={(card) => control.pick(card)}
              onQuickPlay={handleQuickPlay}
              onDropPlay={handleDropPlay}
              onDragActiveChange={setDragPlayActive}
              canDragPlay={canDragPlay}
              quickDoubleTap={uiOptions.quickDoubleTap}
              kbFocusedCardId={kbFocusedCardId}
              animationDuration={animDuration}
              highContrast={fourColorDeck}
              fanOut={uiOptions.fanOut}
              dockZoom={uiOptions.dockZoom}
              trumpBadgeChar={tr("trumpBadgeChar")}
              backStyle={uiOptions.cardBack}
              cardSize={uiOptions.cardSize}
              lang={lang}
            />
          )}

          {/* Action Bar */}
          {board.match !== MatchPhase.Created && (
            <div className="sj-actions">
              {board.match === MatchPhase.Paused && (
                <button type="button" className="sj-action-btn accent" onClick={control.resume}>
                  {tr("resumeMatch")}
                </button>
              )}

              {board.match === MatchPhase.Started && board.game === GamePhase.Draw && (
                <>
                  <button
                    type="button"
                    className="sj-action-btn"
                    disabled={!isMyTurn}
                    onClick={control.draw}
                  >
                    {board.deck.length <= kittySize ? `${tr("claimKitty")} (${board.deck.length})` : tr("drawCard")}
                  </button>
                  <button
                    type="button"
                    className="sj-action-btn accent"
                    disabled={pickedCards.length === 0}
                    onClick={control.bid}
                  >
                    {tr("bidTrump")} ({pickedCards.length})
                  </button>
                </>
              )}

              {board.match === MatchPhase.Started && board.game === GamePhase.Kitty && (
                <button
                  type="button"
                  className="sj-action-btn accent"
                  disabled={!isMyTurn || pickedCards.length !== kittySize}
                  onClick={control.hide}
                >
                  {tr("hideKitty")} ({pickedCards.length}/{kittySize}){!isMobile && isMyTurn && pickedCards.length === kittySize ? " ↵" : ""}
                </button>
              )}

              {board.match === MatchPhase.Started && board.game === GamePhase.Play && (
                <>
                  <button
                    type="button"
                    className="sj-action-btn"
                    disabled={!isMyTurn || pickedCards.length === 0}
                    onClick={control.play}
                  >
                    {tr("play")} ({pickedCards.length}){!isMobile && isMyTurn && pickedCards.length > 0 ? " ↵" : ""}
                  </button>
                  {match.settings.chaoDi && lastCompletedTrick.length === 0 && (
                    <button
                      type="button"
                      className="sj-action-btn accent"
                      disabled={pickedCards.length < 2}
                      onClick={control.bid}
                    >
                      {tr("chaoDiBtn")}
                    </button>
                  )}
                </>
              )}

              {board.match === MatchPhase.Started && board.game === GamePhase.End && (
                <button type="button" className="sj-action-btn accent" onClick={control.next}>
                  {tr("nextGame")}
                </button>
              )}

              {board.match === MatchPhase.Started && board.game === GamePhase.Waiting && (
                <button type="button" className="sj-action-btn secondary" disabled>
                  {tr("waitingOthers")}
                </button>
              )}

              {board.match === MatchPhase.Ended && (
                <button type="button" className="sj-action-btn accent" onClick={() => navigate('/')}>
                  {tr("matchEndedHome")}
                </button>
              )}

              {board.match === MatchPhase.Started &&
                !uiOptions.autoSuggestPlay &&
                ((board.game === GamePhase.Play && isMyTurn) ||
                  (board.game === GamePhase.Kitty && isMyTurn)) && (
                  <button
                    type="button"
                    className="sj-action-btn secondary"
                    data-testid="manual-hint-btn"
                    onClick={(e) => {
                      applyHint();
                      e.currentTarget.blur();
                    }}
                  >
                    💡 {tr("manualHint")}
                  </button>
                )}

              {pickedCards.length > 0 && (
                <button type="button" className="sj-action-btn secondary" onClick={clearSelection}>
                  {tr("clear")}
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {/* Quick Chat & Emoji Popover */}
      {showChatPopover && (
        <div className="sj-chat-popover" data-testid="chat-popover">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <strong style={{ fontSize: "0.86rem" }}>💬 {tr("quickChat")}</strong>
            <button type="button" className="sj-icon-btn" onClick={() => setShowChatPopover(false)}>✕</button>
          </div>
          <div className="sj-chat-emoji-row">
            {QUICK_EMOJIS.map(em => (
              <button
                key={em}
                type="button"
                className="sj-chat-emoji-btn"
                data-testid={`chat-emoji-${em}`}
                onClick={() => sendQuickChat("", em)}
              >
                {em}
              </button>
            ))}
          </div>
          <div className="sj-chat-presets">
            {CHAT_PRESET_KEYS.map(key => (
              <button
                key={key}
                type="button"
                className="sj-chat-preset-btn"
                data-testid={`chat-preset-${key}`}
                onClick={() => sendQuickChat(key, "")}
              >
                {tr(key)}
              </button>
            ))}
          </div>
          <form
            style={{ display: "flex", gap: 6, margin: 0 }}
            onSubmit={(e) => {
              e.preventDefault();
              sendQuickChat("", chatInput);
            }}
          >
            <input
              type="text"
              value={chatInput}
              maxLength={60}
              placeholder={tr("chatPlaceholder")}
              onChange={(e) => setChatInput(e.target.value)}
              style={{ margin: 0, padding: "5px 8px", fontSize: "0.82rem", height: "auto" }}
            />
            <button type="submit" className="sj-icon-btn active" style={{ padding: "5px 10px" }}>
              {tr("sendBtn")}
            </button>
          </form>
        </div>
      )}

      {/* End-of-Round Score & Kitty Reveal Summary Modal */}
      {roundSummary && board.game === GamePhase.End && (
        <div className="sj-modal-backdrop" onClick={() => setRoundSummary(null)}>
          <div className="sj-modal" onClick={(e) => e.stopPropagation()} data-testid="round-summary-modal">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <h3 style={{ margin: 0 }}>
                {roundSummary.defendersWon ? `🛡️ ${tr("defendersHeld")}` : `🗡️ ${tr("attackersWon")}`}
              </h3>
              <button type="button" className="sj-icon-btn" onClick={() => setRoundSummary(null)}>✕</button>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
              <span className="sj-pill">{tr("baseScore")}: {roundSummary.baseScore}</span>
              {roundSummary.kittyBonus > 0 && (
                <span className="sj-kitty-pill">
                  🐱 {tr("kittyBonus")}: +{roundSummary.kittyBonus}
                </span>
              )}
              <span className="sj-pill sj-pill-accent">
                {tr("finalScore")}: {roundSummary.finalScore}/{attackerGoal}
              </span>
            </div>

            <h4 style={{ margin: "8px 0 6px", fontSize: "0.92rem" }}>
              🐱 {tr("revealedKitty")} ({roundSummary.kittyHolderName})
            </h4>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center", marginBottom: 14 }}>
              {roundSummary.kittyCards.map(c => (
                <PlayingCard
                  key={c.id}
                  suit={c.suit}
                  rank={c.rank}
                  width={Math.min(trickCardW, 64)}
                  height={Math.round(Math.min(trickCardW, 64) * 1.4)}
                  isTrump={effectiveSuitOf(c, board.trump) === "TRUMP"}
                  trumpBadgeChar={tr("trumpBadgeChar")}
                  fourColor={fourColorDeck}
                  backStyle={uiOptions.cardBack}
                  lang={lang}
                  className="sj-card-img"
                />
              ))}
            </div>

            <h4 style={{ margin: "8px 0 6px", fontSize: "0.92rem" }}>{tr("levelUpdates")}</h4>
            <ul style={{ listStyle: "none", padding: 0, margin: "0 0 14px", fontSize: "0.88rem" }}>
              {roundSummary.levelChanges.map(lc => {
                const delta = lc.nextLevel - lc.prevLevel;
                return (
                  <li key={lc.pid} style={{ display: "flex", justifyContent: "space-between", padding: "3px 0" }}>
                    <span>
                      {lc.isDefender ? "🛡️" : "🗡️"} <strong>{lc.name}</strong>
                    </span>
                    <span>
                      {tr("lv")}{rankLabel(lc.prevLevel)} → {tr("lv")}{rankLabel(lc.nextLevel)}
                      {delta > 0 ? ` (+${delta})` : ""}
                    </span>
                  </li>
                );
              })}
            </ul>

            <button
              type="button"
              className="sj-action-btn accent"
              style={{ width: "100%" }}
              onClick={() => {
                setRoundSummary(null);
                control.next();
              }}
            >
              {tr("nextGame")}
            </button>
          </div>
        </div>
      )}

      {/* Kitty Modal */}
      {showKittyModal && (
        <div className="sj-modal-backdrop" onClick={() => setShowKittyModal(false)}>
          <div className="sj-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0 }}>{tr("hiddenKitty")} ({board.kitty.length})</h3>
              <button type="button" className="sj-icon-btn" onClick={() => setShowKittyModal(false)}>✕</button>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center", marginTop: 14 }}>
              {board.kitty.map(c => (
                <PlayingCard
                  key={c.id}
                  suit={c.suit}
                  rank={c.rank}
                  width={trickCardW}
                  height={trickCardH}
                  isTrump={effectiveSuitOf(c, board.trump) === "TRUMP"}
                  trumpBadgeChar={tr("trumpBadgeChar")}
                  fourColor={fourColorDeck}
                  backStyle={uiOptions.cardBack}
                  lang={lang}
                  className="sj-card-img"
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Previous Trick Modal */}
      {showLastTrickModal && (
        <div className="sj-modal-backdrop" onClick={() => setShowLastTrickModal(false)}>
          <div className="sj-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0 }}>{tr("previousTrick")}</h3>
              <button type="button" className="sj-icon-btn" onClick={() => setShowLastTrickModal(false)}>✕</button>
            </div>
            {lastCompletedTrick.length === 0 ? (
              <p style={{ marginTop: 12 }}>{tr("noPreviousTrick")}</p>
            ) : (
              <div className="sj-trick-grid" style={{ marginTop: 14 }}>
                {lastCompletedTrick.map(slot => (
                  <div key={slot.pid} className="sj-trick-slot">
                    <span className="sj-trick-label">{slot.name}</span>
                    <div className="sj-trick-cards">
                      {slot.cards.map((card, i) => (
                        <PlayingCard
                          key={card.id}
                          suit={card.suit}
                          rank={card.rank}
                          width={trickCardW}
                          height={trickCardH}
                          fourColor={fourColorDeck}
                          backStyle={uiOptions.cardBack}
                          lang={lang}
                          className="sj-card-img"
                          style={{
                            marginLeft: i === 0 ? 0 : -Math.round(trickCardW * 0.52),
                          }}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Logs Modal */}
      {showLogsModal && (
        <div className="sj-modal-backdrop" onClick={() => setShowLogsModal(false)}>
          <div className="sj-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0 }}>{tr("gameLogs")}</h3>
              <button type="button" className="sj-icon-btn" onClick={() => setShowLogsModal(false)}>✕</button>
            </div>
            <ul style={{ marginTop: 12, paddingLeft: 18 }}>
              {logs.slice().reverse().map((l, idx) => (
                <li key={idx} style={{ marginBottom: 4 }}>{l}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {showHelpModal && (
        <div className="sj-modal-backdrop" onClick={() => setShowHelpModal(false)}>
          <div className="sj-modal" onClick={(e) => e.stopPropagation()} data-testid="help-modal">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h3 style={{ margin: 0 }}>{lang === "zh" ? "升级规则速查" : "Sheng Ji Quick Help"}</h3>
              <button type="button" className="sj-icon-btn" onClick={() => setShowHelpModal(false)}>✕</button>
            </div>
            <ul style={{ paddingLeft: 18, margin: "0 0 14px", fontSize: "0.9rem", lineHeight: 1.55 }}>
              <li>
                {lang === "zh"
                  ? "主牌大小：大王 > 小王 > 正主级牌 > 副主级牌 > 主花色 A~3（手牌中带金色「主」标）。"
                  : "Trump order: Big Joker > Small Joker > Trump-suit Level > Off-suit Level > Trump A..3 (marked with gold ★)."}
              </li>
              <li>
                {lang === "zh"
                  ? "跟牌规则：必须跟领出花色；领出对子或拖拉机时，手里同花色有对子/拖拉机必须跟出。"
                  : "Follow suit: You must follow the led suit. If a pair or tractor is led and you hold one in that suit, you must play it."}
              </li>
              <li>
                {lang === "zh"
                  ? "分牌：5 = 5分，10 = 10分，K = 10分。两副牌局闲家抓够 80 分即可上台。"
                  : "Points: 5 = 5 pts, 10 = 10 pts, K = 10 pts. Attackers need 80+ pts (2 decks) to take over."}
              </li>
              <li>
                {lang === "zh"
                  ? "快捷操作：双击手牌快速出单牌/对子；电脑端按 Space 推荐选牌、Enter 出牌、Esc 重选、←/→/↑ 键盘选牌。"
                  : "Fast Controls: Double-click/double-tap a card to Quick-Play singles/pairs; on laptop press Space for Hint, Enter to Play, Esc to Clear, or ←/→/↑ to pick cards."}
              </li>
            </ul>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <a
                role="button"
                className="secondary"
                href={`${getBasePath()}/tutorial`}
                target="_blank"
                rel="noreferrer"
                style={{ margin: 0, padding: "8px 14px", fontSize: "0.86rem" }}
              >
                {lang === "zh" ? "打开互动教程 ↗" : "Open Interactive Tutorial ↗"}
              </a>
              <button type="button" className="sj-action-btn" onClick={() => setShowHelpModal(false)}>
                {tr("done")}
              </button>
            </div>
          </div>
        </div>
      )}

      {showStatsModal && <StatsModal onClose={() => setShowStatsModal(false)} />}

      {showOptionsModal && (
        <UIOptionsModal
          options={uiOptions}
          onChange={setUiOptions}
          onClose={() => setShowOptionsModal(false)}
        />
      )}

      {showCounterModal && counterSummary && selfPlayer && (
        <CardCounterModal
          options={match.settings.cardCounting}
          summary={counterSummary}
          players={players}
          viewerPid={selfPlayer.pid}
          onClose={() => setShowCounterModal(false)}
        />
      )}

      {/* Status Codes reference kept for compatibility */}
      <span style={{ display: "none" }}>{STATUS_CODES.Winner.description}</span>

      <AnimatePresence initial={false} mode="wait">
        {error.show && <Error error={error} onClose={() => setError(new ErrorState())} />}
      </AnimatePresence>
    </div>
  );
}
