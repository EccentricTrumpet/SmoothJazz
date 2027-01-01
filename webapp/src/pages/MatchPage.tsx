import { AnimatePresence } from "framer-motion";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Manager, Socket } from "socket.io-client";
import { Card, IControl } from "../abstractions";
import { GamePhase, MatchPhase, Suit } from "../abstractions/enums";
import { CardsEvent, JoinEvent, MatchResponse, PlayerEvent, seatOf } from "../abstractions/messages";
import { BoardState, CardState, ErrorState, PlayerState, TrumpState } from "../abstractions/states";
import {
  CardsUpdate, EndUpdate, ErrorUpdate, MatchUpdate, PlayerUpdate, StartUpdate, TeamUpdate
} from "../abstractions/updates";
import { CardCounterModal, Error, ResponsiveHand, UIOptionsModal } from "../components";
import { STATUS_CODES } from "../Constants";
import {
  computeCardCounter,
  effectiveSuitOf,
  hasAnyCardCounting,
  TrickRecord,
} from "../utils/cardCounter";
import { perfMonitor } from "../utils/perf";
import { getBasePath, socketConfig } from "../utils/basePath";
import {
  getAnimationDuration,
  getCardBackFilter,
  getTrickCleanupDelay,
  loadUIOptions,
  saveUIOptions,
  t,
  UIOptions,
} from "../utils/uiOptions";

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

export default function MatchPage() {
  const navigate = useNavigate();
  const { id } = useParams();
  const matchId = Number(id);
  const { state } = useLocation();
  const [name] = useState<string>(state?.name);
  const match = useMemo(() => new MatchResponse(state?.match), [state]);

  // Redirect to join match if missing required match data
  useEffect(() => {
    if (!state || !name)
      navigate(`/joinMatch?match_id=${matchId}`);
  }, [name, navigate, matchId, state]);

  // Viewport tracking
  const [viewportWidth, setViewportWidth] = useState(window.innerWidth);
  useEffect(() => {
    const resize = () => setViewportWidth(window.innerWidth);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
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
  const [trickHistory, setTrickHistory] = useState<TrickRecord[]>([]);
  const [dragPlayActive, setDragPlayActive] = useState(false);
  const [uiOptions, setUiOptions] = useState<UIOptions>(() => loadUIOptions());
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  const handleUiOptionsChange = (next: UIOptions) => {
    setUiOptions(next);
    saveUIOptions(next);
  };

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

        setBoard(prev => {
          if (update.score !== undefined)
            addLog(`${winnerName} won the trick${update.score! > prev.score
              ? ` (+${update.score! - prev.score} pts)` : ""}`);
          return prev.update({ winnerPID: update.hintPID });
        });

        return updated;
      });
    };

    const cleanupTrickAsync = async (score?: number, activePID?: number) => {
      await new Promise(f => setTimeout(f, getTrickCleanupDelay(loadUIOptions().animationSpeed)));

      setPlayers(prev => {
        const trash: CardState[] = [];
        const nextPlayers = prev.map(player => {
          player.play.forEach(card => trash.push(card.reset({ turn: 0 })));
          return player.update({ play: [] });
        });

        setBoard(prev => prev.update({
          trash: [...prev.trash, ...trash], activePID: activePID, winnerPID: -1, score: score
        }));

        return nextPlayers;
      });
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
        const south = update.PID === thisPID ? prev.length : prev.findIndex(p => p.pid === thisPID);
        const seat = seatOf(prev.length, south, match.settings.seats);
        return [...prev, new PlayerState(update.PID, update.name, update.level, seat)];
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
      const update = new StartUpdate(obj);
      addLog(`Level ${rankLabel(update.rank)} game started`);

      setPlayers(prev => prev.map(player => player.update({ hand: [], play: [] })));
      setTrickHistory([]);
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
      }); });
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

    socket.on("play", async (obj) => {
      const update = new CardsUpdate(obj);
      playCards(update);

      if (update.score === undefined) {
        setBoard(prev => prev.update({ activePID: update.nextPID }));
      } else {
        await cleanupTrickAsync(update.score, update.nextPID);
      }
    });

    socket.on("end", async (obj) => {
      const update = new EndUpdate(obj);
      playCards(update.play);
      await cleanupTrickAsync(update.play.score);
      await new Promise(f => setTimeout(f, 850));

      const kittyCards = toCardDict(update.kitty.cards);
      setBoard(prev => {
        prev.kitty.forEach(card => card.update(kittyCards.get(card.id)));
        setPlayers(prevPlayers => prevPlayers.map(player => {
          if (player.pid === update.kitty.pid) {
            const pName = prevPlayers.find(p => p.pid === update.kitty.pid)?.name;
            addLog(`${pName}'s kitty: ${update.kitty.cards.map(c => c.toString()).join(", ")}`);
            addLog(`${prev.defenders.includes(update.kitty.nextPID!) ? "Defenders" : "Attackers"} won (score: ${update.kitty.score})`);
          }
          return player.update({
            level: update.levels.get(player.pid),
            play: player.pid === update.kitty.pid ? prev.kitty : player.play
          });
        }));

        return prev.update({
          kitty: [],
          activePID: update.kitty.nextPID,
          game: GamePhase.End,
          score: update.kitty.score,
        });
      });
    });

    socket.on("sync", (obj) => {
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

        return prev.update({
          deck: (obj.deck || []).map((c: any) => makeCard(c, opts)),
          kitty: (obj.kitty || []).map((c: any) => makeCard(c, opts)),
          trump: new TrumpState(
            Number(obj.totalCards || 108),
            Number(obj.trumpRank || 2),
            (obj.trumpSuit || Suit.Joker) as Suit,
          ),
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

    socket.emit("join", new JoinEvent(Number(matchId), name));

    return () => {
      ["timer", "sync", "end", "play", "chao_di", "kitty", "bid", "draw", "match", "start", "join", "leave", "error"]
        .forEach(ev => socket.off(ev));
    };
  }, [socket, name, matchId, match, navigate]);

  const controlledPid = match.settings.debug && board.activePID >= 0 ? board.activePID : PID;
  const selfPlayer = players.find(p => p.pid === controlledPid) || players.find(p => p.pid === PID);
  const opponents = players.filter(p => p.pid !== selfPlayer?.pid);
  const pickedCards = selfPlayer?.hand.filter(c => c.next.picked) ?? [];
  const isMyTurn = board.activePID === selfPlayer?.pid;
  const isMobile = viewportWidth < 768;

  const clearSelection = useCallback(() => {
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
    pick = (picked: CardState) => setPlayers(prev => prev.map(player => player.update({
      hand: player.hand.map(card => card.reset({
        picked: (card.id === picked.id && (match.settings.debug || player.pid === PID)) !== card.next.picked
      }))
    })));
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

  const lang = uiOptions.language;
  const animDuration = getAnimationDuration(uiOptions.animationSpeed);
  const backFilter = getCardBackFilter(uiOptions.cardBack);
  const highContrast = uiOptions.deckStyle === "high-contrast";

  const kittySize = match.settings.seats === 6 ? 6 : 8;
  const phaseLabel =
    board.match === MatchPhase.Created ? t(lang, "lobby") :
    board.match === MatchPhase.Paused ? t(lang, "paused") :
    board.match === MatchPhase.Ended ? t(lang, "matchOver") :
    board.game === GamePhase.Draw ? (board.deck.length <= kittySize ? t(lang, "bidOrKitty") : t(lang, "drawing")) :
    board.game === GamePhase.Kitty ? `${t(lang, "hideKitty")} (${kittySize})` :
    board.game === GamePhase.Play ? t(lang, "playing") :
    board.game === GamePhase.End ? t(lang, "roundComplete") : t(lang, "waiting");

  const trumpLabel =
    board.trump.suit === Suit.Joker || board.trump.suit === Suit.Unknown
      ? `${t(lang, "noTrump")} (${rankLabel(board.trump.rank || 2)})`
      : `${SUIT_SYMBOL[board.trump.suit]}${rankLabel(board.trump.rank || 2)}`;

  const trickCardW = isMobile ? 74 : 92;
  const trickCardH = Math.round(trickCardW * 1.4);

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
    const decks = Math.max(2, Math.floor((match.settings.seats + 1) / 2));
    return computeCardCounter(
      trickHistory,
      board.trump,
      decks,
      players.map(p => p.pid),
      selfPlayer.pid,
      selfPlayer.hand.map(c => c.card())
    );
  }, [cardCountingEnabled, trickHistory, board.trump, match.settings.seats, players, selfPlayer]);

  const canDragPlay =
    board.match === MatchPhase.Started &&
    ((board.game === GamePhase.Play && isMyTurn) ||
      board.game === GamePhase.Draw ||
      (board.game === GamePhase.Kitty && isMyTurn));

  if (!socket) {
    return (
      <div className="sj-table" style={{ alignItems: "center", justifyContent: "center" }}>
        <h2>Connecting to Match #{matchId}...</h2>
      </div>
    );
  }

  return (
    <div className="sj-table">
      {/* Top Status HUD */}
      <header className="sj-hud">
        <div className="sj-hud-group">
          <span className="sj-pill">#{matchId} · {phaseLabel}</span>
          {board.match >= MatchPhase.Started && (
            <>
              <span className="sj-pill sj-pill-accent" data-testid="trump-badge">
                Trump: {trumpLabel}
              </span>
              <span className="sj-pill" data-testid="score-badge">
                Score: {board.score}
              </span>
              {board.deck.length > 0 && (
                <span className="sj-pill">Deck: {board.deck.length}</span>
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
          <button type="button" className="sj-icon-btn" onClick={copyInviteLink}>
            {copiedInvite ? "✓ Copied" : "Share"}
          </button>
          {board.kitty.length > 0 && (
            <button type="button" className="sj-icon-btn" onClick={() => setShowKittyModal(true)}>
              Kitty ({board.kitty.length})
            </button>
          )}
          {match.settings.logs && (
            <button type="button" className="sj-icon-btn" onClick={() => setShowLogsModal(true)}>
              Logs
            </button>
          )}
          {cardCountingEnabled && board.match >= MatchPhase.Started && (
            <button type="button" className="sj-icon-btn" onClick={() => setShowCounterModal(true)}>
              🧮 Counter
            </button>
          )}
          {board.match === MatchPhase.Started && (
            <button type="button" className="sj-icon-btn" onClick={control.pause}>
              Pause
            </button>
          )}
          {board.match === MatchPhase.Paused && (
            <button type="button" className="sj-icon-btn" onClick={control.resume}>
              {t(lang, "resume")}
            </button>
          )}
          <button type="button" className="sj-icon-btn" onClick={() => setShowOptionsModal(true)} aria-label="UI Options">
            ⚙
          </button>
          <button type="button" className="sj-icon-btn" onClick={() => navigate("/tutorial")} aria-label="Tutorial">
            ?
          </button>
        </div>
      </header>

      {/* Opponents Row */}
      {opponents.length > 0 && (
        <section className="sj-opponents" aria-label="Opponents">
          {opponents.map(p => {
            const isDef = board.defenders.includes(p.pid);
            const isKitty = board.kittyPID === p.pid;
            const isActive = board.activePID === p.pid && board.match === MatchPhase.Started;
            const isWin = board.winnerPID === p.pid;
            return (
              <div
                key={p.pid}
                className={`sj-seat-badge ${isActive ? "active" : ""} ${isWin ? "winner" : ""}`}
              >
                <div className="sj-seat-row">
                  <span className="sj-seat-name">
                    {isWin ? "🏆 " : ""}{p.name}
                  </span>
                  <span>Lv {rankLabel(p.level)}</span>
                </div>
                <div className="sj-seat-row" style={{ opacity: 0.85 }}>
                  <span>
                    {board.match >= MatchPhase.Started
                      ? `${isKitty ? "🐱 " : ""}${isDef ? "🛡️ Def" : "🗡️ Atk"}`
                      : "Ready"}
                  </span>
                  <span>🃏 {p.hand.length}</span>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Center Table Arena */}
      <main className="sj-arena">
        {dragPlayActive && canDragPlay && (
          <div
            data-testid="drop-play-zone"
            style={{
              position: "absolute",
              inset: 12,
              borderRadius: 16,
              border: "3px dashed var(--sj-accent)",
              background: "rgba(245, 185, 66, 0.14)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              pointerEvents: "none",
              zIndex: 25,
              fontSize: "1.1rem",
              fontWeight: 800,
              color: "var(--sj-accent)",
            }}
          >
            {board.game === GamePhase.Draw
              ? "⬆ Release to Bid Trump"
              : board.game === GamePhase.Kitty
              ? "⬆ Release to Hide Kitty"
              : "⬆ Release to Play Card(s)"}
          </div>
        )}
        {board.match === MatchPhase.Created ? (
          <div className="sj-lobby-card">
            <h2 style={{ marginTop: 0 }}>Match #{matchId} Lobby</h2>
            <p>
              Waiting for players ({players.length} / {match.settings.seats})
            </p>
            <ul style={{ listStyle: "none", padding: 0, margin: "12px 0" }}>
              {players.map(p => (
                <li key={p.pid} style={{ padding: "4px 0", fontWeight: 600 }}>
                  • {p.name} {p.pid === PID ? "(You)" : ""}
                </li>
              ))}
            </ul>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
              <button type="button" className="sj-action-btn" onClick={control.addAi}>
                + Add AaronAI
              </button>
              <button type="button" className="sj-action-btn accent" onClick={fillWithAi}>
                Fill with AI &amp; Start
              </button>
              <button type="button" className="sj-action-btn secondary" onClick={copyInviteLink}>
                {copiedInvite ? "✓ Link Copied" : "Copy Invite Link"}
              </button>
              <button type="button" className="sj-action-btn danger" onClick={control.leave}>
                Leave
              </button>
            </div>
          </div>
        ) : (
          <>
            {board.calledCards.length > 0 && (
              <div className="sj-pill sj-pill-accent" style={{ marginBottom: 8 }}>
                Partner Card:{" "}
                {board.calledCards
                  .map(c => `${SUIT_SYMBOL[c.suit] || c.suit}${rankLabel(c.rank)} (#${c.occurrence}${c.found ? " ✓" : ""})`)
                  .join(", ")}
              </div>
            )}

            {board.game === GamePhase.Draw && board.deck.length > 0 && (
              <div className="sj-deck-area">
                <div
                  className="sj-deck-stack"
                  onClick={() => control.draw()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") control.draw(); }}
                  data-testid="deck-pile"
                >
                  <img
                    className="sj-card-img"
                    style={{ width: trickCardW, height: trickCardH, filter: backFilter }}
                    src={require(`../assets/${board.options.back}`)}
                    alt="Deck"
                  />
                  <span className="sj-pill sj-pill-accent">
                    {board.deck.length <= kittySize
                      ? `Tap to Claim Kitty (${board.deck.length})`
                      : `Tap to Draw (${board.deck.length})`}
                  </span>
                </div>
              </div>
            )}

            {/* Played cards / Current trick */}
            <div className="sj-trick-grid" style={{ marginTop: board.game === GamePhase.Draw ? 12 : 0 }}>
              {players.filter(p => p.play.length > 0).map(p => (
                <div
                  key={p.pid}
                  className={`sj-trick-slot ${board.winnerPID === p.pid ? "winning" : ""}`}
                >
                  <span className="sj-trick-label">
                    {board.winnerPID === p.pid ? "🏆 " : ""}{p.name}
                  </span>
                  <div className="sj-trick-cards">
                    {p.play.map((card, i) => (
                      <img
                        key={card.id}
                        className="sj-card-img"
                        style={{
                          width: trickCardW,
                          height: trickCardH,
                          marginLeft: i === 0 ? 0 : -Math.round(trickCardW * 0.55),
                        }}
                        src={require(`../assets/${card.png()}`)}
                        alt={card.card().toString()}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </main>

      {/* Player Hand & Bottom Controls */}
      {selfPlayer && (
        <section className="sj-hand-shell">
          <div className="sj-self-bar">
            <div className="sj-hud-group">
              <strong>
                {selfPlayer.name} {match.settings.debug ? `(Controlling)` : ""}
              </strong>
              {board.match >= MatchPhase.Started && (
                <>
                  <span className="sj-pill">
                    {board.kittyPID === selfPlayer.pid ? "🐱 " : ""}
                    {board.defenders.includes(selfPlayer.pid) ? "🛡️ Defender" : "🗡️ Attacker"}
                  </span>
                  <span className="sj-pill">Lv {rankLabel(selfPlayer.level)}</span>
                </>
              )}
              {isMyTurn && board.match === MatchPhase.Started && (
                <span className="sj-pill sj-pill-turn" data-testid="your-turn-badge">
                  YOUR TURN
                </span>
              )}
            </div>
            <div className="sj-hud-group">
              {pickedCards.length > 0 && (
                <span className="sj-pill sj-pill-accent">
                  Selected ({pickedCards.length}): {pickedCards.map(c => c.card().toString()).join(" ")}
                </span>
              )}
              <span className="sj-pill">Hand: {selfPlayer.hand.length}</span>
            </div>
          </div>

          {selfPlayer.hand.length > 0 && (
            <ResponsiveHand
              cards={selfPlayer.hand}
              trump={board.trump}
              viewportWidth={viewportWidth}
              onPick={(card) => control.pick(card)}
              onDropPlay={handleDropPlay}
              onDragActiveChange={setDragPlayActive}
              canDragPlay={canDragPlay}
              animationDuration={animDuration}
              highContrast={highContrast}
              fanOut={uiOptions.fanOut}
              dockZoom={uiOptions.dockZoom}
            />
          )}

          {/* Action Bar */}
          {board.match !== MatchPhase.Created && (
            <div className="sj-actions">
              {board.match === MatchPhase.Paused && (
                <button type="button" className="sj-action-btn accent" onClick={control.resume}>
                  Resume Match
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
                    {board.deck.length <= kittySize ? `Claim Kitty (${board.deck.length})` : "Draw Card"}
                  </button>
                  <button
                    type="button"
                    className="sj-action-btn accent"
                    disabled={pickedCards.length === 0}
                    onClick={control.bid}
                  >
                    Bid Trump ({pickedCards.length})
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
                  Hide Kitty ({pickedCards.length}/{kittySize})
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
                    Play ({pickedCards.length})
                  </button>
                  {match.settings.chaoDi && board.trash.length === 0 && (
                    <button
                      type="button"
                      className="sj-action-btn accent"
                      disabled={pickedCards.length < 2}
                      onClick={control.bid}
                    >
                      Chao Di (抄底)
                    </button>
                  )}
                </>
              )}

              {board.match === MatchPhase.Started && board.game === GamePhase.End && (
                <button type="button" className="sj-action-btn accent" onClick={control.next}>
                  Next Game
                </button>
              )}

              {board.match === MatchPhase.Started && board.game === GamePhase.Waiting && (
                <button type="button" className="sj-action-btn secondary" disabled>
                  Waiting for other players...
                </button>
              )}

              {board.match === MatchPhase.Ended && (
                <button type="button" className="sj-action-btn accent" onClick={() => navigate('/')}>
                  Match Ended · Back Home
                </button>
              )}

              {pickedCards.length > 0 && (
                <button type="button" className="sj-action-btn secondary" onClick={clearSelection}>
                  Clear
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {/* Kitty Modal */}
      {showKittyModal && (
        <div className="sj-modal-backdrop" onClick={() => setShowKittyModal(false)}>
          <div className="sj-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0 }}>Hidden Kitty ({board.kitty.length})</h3>
              <button type="button" className="sj-icon-btn" onClick={() => setShowKittyModal(false)}>✕</button>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center", marginTop: 14 }}>
              {board.kitty.map(c => (
                <img
                  key={c.id}
                  className="sj-card-img"
                  style={{ width: trickCardW, height: trickCardH }}
                  src={require(`../assets/${c.png()}`)}
                  alt={c.card().toString()}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Logs Modal */}
      {showLogsModal && (
        <div className="sj-modal-backdrop" onClick={() => setShowLogsModal(false)}>
          <div className="sj-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0 }}>Game Logs</h3>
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

      {showOptionsModal && (
        <UIOptionsModal
          options={uiOptions}
          onChange={handleUiOptionsChange}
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
