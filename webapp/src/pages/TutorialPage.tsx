import { useState } from "react";
import { Link } from "react-router-dom";
import { Suit } from "../abstractions/enums";
import { PlayingCard } from "../components";
import { useUIOptions } from "../utils/UIOptionsContext";

interface TutorialCard {
  id: string;
  asset: string;
  label: string;
}

interface Scenario {
  id: number;
  titleEn: string;
  titleZh: string;
  promptEn: string;
  promptZh: string;
  contextEn: string;
  contextZh: string;
  hand: TutorialCard[];
  expectedIds: string[];
  successEn: string;
  successZh: string;
  hintEn: string;
  hintZh: string;
}

const SCENARIOS: Scenario[] = [
  {
    id: 1,
    titleEn: "1. Declaring Trump (Bid)",
    titleZh: "1. 亮主 / 叫主",
    contextEn: "Current Level: 2 · No trump declared yet.",
    contextZh: "当前级别：打 2 · 尚未定主。",
    promptEn: "Tap the level card that lets you declare Spades (♠) as Trump.",
    promptZh: "点击可以亮出黑桃（♠）为主牌的级牌。",
    hand: [
      { id: "S2", asset: "S2.png", label: "♠2" },
      { id: "SA", asset: "S1.png", label: "♠A" },
      { id: "H7", asset: "H7.png", label: "♥7" },
      { id: "DK", asset: "D13.png", label: "♦K" },
      { id: "C9", asset: "C9.png", label: "♣9" },
    ],
    expectedIds: ["S2"],
    successEn: "Correct! Playing a level card (♠2) declares Spades as the trump suit.",
    successZh: "正确！亮出当前级牌 ♠2 即可定黑桃为主花色。",
    hintEn: "Only cards matching the current level (2) or a pair of Jokers can declare trump.",
    hintZh: "只有当前级牌（2）或一对大小王可以叫主。",
  },
  {
    id: 2,
    titleEn: "2. Spotting Point Cards",
    titleZh: "2. 识别分牌（5、10、K）",
    contextEn: "In Sheng Ji, attackers need 80+ points (2 decks) to take over as defenders.",
    contextZh: "两副牌局中，闲家拿到 80 分即可上台做庄。",
    promptEn: "Select ALL point-bearing cards in this hand (worth 5 or 10 points each).",
    promptZh: "选出手牌中所有带分数的牌（5分或10分）。",
    hand: [
      { id: "H5", asset: "H5.png", label: "♥5" },
      { id: "D10", asset: "D10.png", label: "♦10" },
      { id: "CK", asset: "C13.png", label: "♣K" },
      { id: "SA", asset: "S1.png", label: "♠A" },
      { id: "HQ", asset: "H12.png", label: "♥Q" },
    ],
    expectedIds: ["H5", "D10", "CK"],
    successEn: "Nice! 5 = 5 pts, 10 = 10 pts, K = 10 pts (25 pts total here). Aces and Queens are 0 pts!",
    successZh: "答对了！5=5分，10=10分，K=10分（共25分），A 和 Q 都不计分。",
    hintEn: "Remember: 5s are worth 5 points, and 10s & Kings are worth 10 points.",
    hintZh: "记住：5、10、K 是分牌，分别是 5分、10分、10分。",
  },
  {
    id: 3,
    titleEn: "3. Mandatory Pair Follow",
    titleZh: "3. 必须跟对子",
    contextEn: "Trump: ♠2 · Leader played a Heart Pair (♥Q ♥Q).",
    contextZh: "主牌：♠2 · 领出红桃对子（♥Q ♥Q）。",
    promptEn: "You have Hearts in hand. Select the ONLY legal 2-card follow.",
    promptZh: "你手里有红桃，请选出唯一合法的跟牌组合。",
    hand: [
      { id: "H4a", asset: "H4.png", label: "♥4" },
      { id: "H4b", asset: "H4.png", label: "♥4" },
      { id: "HA", asset: "H1.png", label: "♥A" },
      { id: "H9", asset: "H9.png", label: "♥9" },
      { id: "S8", asset: "S8.png", label: "♠8" },
    ],
    expectedIds: ["H4a", "H4b"],
    successEn: "Spot on! When a pair is led and you hold a pair in that suit, you MUST play a pair.",
    successZh: "完全正确！当领出对子且你同花色有对子时，必须出对子跟牌。",
    hintEn: "If you have a pair in the led suit (Hearts), you cannot break it to play two singles.",
    hintZh: "同花色有对子时不能拆对，必须跟出红桃对子 ♥4♥4。",
  },
  {
    id: 4,
    titleEn: "4. Trumping with a Tractor",
    titleZh: "4. 用主牌拖拉机毙牌",
    contextEn: "Trump: ♠2 · Leader played ♦K ♦K ♦Q ♦Q. You have NO Diamonds!",
    contextZh: "主牌：♠2 · 领出 ♦K♦K♦Q♦Q，你没有方块！",
    promptEn: "Select the 4-card trump tractor that beats the Diamond tractor.",
    promptZh: "选出能毙掉方块拖拉机的 4 张主牌拖拉机。",
    hand: [
      { id: "S8a", asset: "S8.png", label: "♠8" },
      { id: "S8b", asset: "S8.png", label: "♠8" },
      { id: "S9a", asset: "S9.png", label: "♠9" },
      { id: "S9b", asset: "S9.png", label: "♠9" },
      { id: "C3", asset: "C3.png", label: "♣3" },
      { id: "H6", asset: "H6.png", label: "♥6" },
    ],
    expectedIds: ["S8a", "S8b", "S9a", "S9b"],
    successEn: "Boom! Adjacent trump pairs (♠8♠8♠9♠9) form a tractor and trump the non-trump tractor!",
    successZh: "漂亮！相邻主牌对子（♠8♠8♠9♠9）组成主牌拖拉机，成功毙牌！",
    hintEn: "To beat a 2-pair tractor when void, play a 2-pair trump tractor (two adjacent pairs of Spades).",
    hintZh: "断门毙两连对拖拉机需要出两连对主牌拖拉机（♠8♠8♠9♠9）。",
  },
  {
    id: 5,
    titleEn: "5. Safe Tossing (甩牌)",
    titleZh: "5. 安全甩牌",
    contextEn: "Trump: ♥2 · You lead Clubs. Opponents still hold ♣Q and ♣J (no higher Aces or Kings remain).",
    contextZh: "主牌：♥2 · 你领出梅花。外面还有 ♣Q 和 ♣J，没有更大的 A 或 K。",
    promptEn: "Select the largest combination you can SAFELY toss without getting penalized.",
    promptZh: "选出可以安全甩出、不会被罚牌的最大组合。",
    hand: [
      { id: "CA", asset: "C1.png", label: "♣A" },
      { id: "CKa", asset: "C13.png", label: "♣K" },
      { id: "CKb", asset: "C13.png", label: "♣K" },
      { id: "C5", asset: "C5.png", label: "♣5" },
    ],
    expectedIds: ["CA", "CKa", "CKb"],
    successEn: "Masterful! ♣A is the highest single and ♣K♣K is the highest pair, while ♣5 would fail against ♣Q/♣J.",
    successZh: "太棒了！♣A 是最大单张，♣K♣K 是最大对子，带 ♣5 甩牌会被 ♣Q 压制受罚。",
    hintEn: "Every unit in a toss must be unbeatable by opponents. Leave out the low single ♣5!",
    hintZh: "甩牌的每一部分都必须外面无人能大过，别带小单张 ♣5！",
  },
];

export default function TutorialPage() {
  const { lang, toggleLanguage, options } = useUIOptions();
  const isZh = lang === "zh";
  const fourColor = options.deckStyle === "high-contrast";
  const [tab, setTab] = useState<"interactive" | "guide">("interactive");
  const [step, setStep] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [completed, setCompleted] = useState<number[]>([]);

  const current = SCENARIOS[step];

  const toggleCard = (id: string) => {
    setFeedback(null);
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const checkAnswer = () => {
    const a = [...selected].sort().join(",");
    const b = [...current.expectedIds].sort().join(",");
    if (a === b) {
      setFeedback({ ok: true, text: isZh ? current.successZh : current.successEn });
      if (!completed.includes(current.id)) {
        setCompleted((prev) => [...prev, current.id]);
      }
    } else {
      setFeedback({ ok: false, text: isZh ? current.hintZh : current.hintEn });
    }
  };

  const goStep = (nextIdx: number) => {
    setStep(nextIdx);
    setSelected([]);
    setFeedback(null);
  };

  return (
    <div className="sj-page" style={{ maxWidth: 740 }}>
      <div className="sj-topbar">
        <h1 style={{ margin: 0, fontSize: "1.6rem" }}>{isZh ? "升级新手教程" : "Sheng Ji Tutorial"}</h1>
        <div className="sj-topbar-actions">
          <button type="button" className="secondary outline sj-lang-btn" onClick={toggleLanguage}>
            {isZh ? "EN" : "中文"}
          </button>
          <Link to="/">{isZh ? "返回首页" : "Home"}</Link>
        </div>
      </div>

      <div className="sj-btn-grid" style={{ marginBottom: 20 }}>
        <button
          type="button"
          className={tab === "interactive" ? "" : "secondary outline"}
          onClick={() => setTab("interactive")}
        >
          {isZh ? `互动练习 (${completed.length}/${SCENARIOS.length})` : `Interactive Scenarios (${completed.length}/${SCENARIOS.length})`}
        </button>
        <button
          type="button"
          className={tab === "guide" ? "" : "secondary outline"}
          onClick={() => setTab("guide")}
        >
          {isZh ? "文字规则速查" : "Quick Rules Guide"}
        </button>
      </div>

      {tab === "interactive" ? (
        <article data-testid="tutorial-scenario" style={{ borderRadius: 16 }}>
          <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <strong>{isZh ? current.titleZh : current.titleEn}</strong>
            <span>
              {step + 1} / {SCENARIOS.length}
            </span>
          </header>

          <p style={{ marginBottom: 6, opacity: 0.85 }}>
            {isZh ? current.contextZh : current.contextEn}
          </p>
          <p style={{ fontWeight: 700, marginBottom: 16 }}>
            {isZh ? current.promptZh : current.promptEn}
          </p>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "center",
              gap: 10,
              padding: "18px 8px",
              borderRadius: 12,
              background: "radial-gradient(circle, #1d6b44, #0f3d25)",
            }}
          >
            {current.hand.map((c) => {
              const isPicked = selected.includes(c.id);
              return (
                <button
                  type="button"
                  key={c.id}
                  data-testid={`tutorial-card-${c.id}`}
                  aria-pressed={isPicked}
                  onClick={() => toggleCard(c.id)}
                  className={`sj-card-btn ${isPicked ? "sj-card-picked" : ""}`}
                  style={{
                    transform: isPicked ? "translateY(-14px) scale(1.04)" : "none",
                    transition: "transform 0.15s",
                  }}
                >
                  <PlayingCard
                    suit={c.asset[0] as Suit}
                    rank={Number(c.asset.slice(1, -4))}
                    width={92}
                    height={128}
                    fourColor={fourColor}
                    backStyle={options.cardBack}
                    lang={lang}
                    className="sj-card-img"
                  />
                </button>
              );
            })}
          </div>

          {feedback && (
            <p
              data-testid="tutorial-feedback"
              style={{
                marginTop: 14,
                padding: "10px 14px",
                borderRadius: 10,
                fontWeight: 600,
                background: feedback.ok ? "rgba(43, 182, 115, 0.2)" : "rgba(224, 90, 90, 0.2)",
                border: `1px solid ${feedback.ok ? "#2bb673" : "#e05a5a"}`,
              }}
            >
              {feedback.ok ? "✓ " : "✗ "}
              {feedback.text}
            </p>
          )}

          <footer style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "space-between" }}>
            <button
              type="button"
              className="secondary"
              style={{ width: "auto", margin: 0 }}
              disabled={step === 0}
              onClick={() => goStep(step - 1)}
            >
              {isZh ? "上一题" : "Previous"}
            </button>
            <button
              type="button"
              style={{ width: "auto", margin: 0 }}
              onClick={checkAnswer}
              data-testid="tutorial-check-btn"
            >
              {isZh ? "检查答案" : "Check Answer"}
            </button>
            {step < SCENARIOS.length - 1 ? (
              <button
                type="button"
                className="secondary"
                style={{ width: "auto", margin: 0 }}
                onClick={() => goStep(step + 1)}
              >
                {isZh ? "下一题 →" : "Next →"}
              </button>
            ) : (
              <Link role="button" to="/newMatch" style={{ margin: 0 }}>
                {isZh ? "去开一局实战 →" : "Start a Match →"}
              </Link>
            )}
          </footer>
        </article>
      ) : (
        <article style={{ borderRadius: 16 }}>
          <h3>{isZh ? "1. 游戏目标" : "1. Objective"}</h3>
          <p>
            {isZh
              ? "升级（拖拉机）是分组对抗的吃墩抓分纸牌游戏。双方从 2 级开始，先打过 A 级的一方获胜。"
              : "Sheng Ji (Tractor) is a partnership trick-taking game. Teams start at Level 2 and race to level up past Ace."}
          </p>

          <h3>{isZh ? "2. 主牌大小顺序" : "2. Trump Hierarchy"}</h3>
          <ol>
            <li>{isZh ? "大王 (Big Joker)" : "Big Joker"}</li>
            <li>{isZh ? "小王 (Small Joker)" : "Small Joker"}</li>
            <li>{isZh ? "主花色级牌（如打 2 定黑桃主时的 ♠2）" : "Trump-Suit Level Card (e.g., ♠2 when level is 2 & Spades trump)"}</li>
            <li>{isZh ? "副花色级牌（♥2, ♣2, ♦2）" : "Off-Suit Level Cards (♥2, ♣2, ♦2)"}</li>
            <li>{isZh ? "主花色其余牌：A > K > Q > J > 10 > ... > 3" : "Remaining Trump Suit cards: A > K > Q > J > 10 > ... > 3"}</li>
          </ol>

          <h3>{isZh ? "3. 计分与升级" : "3. Scoring & Leveling Up"}</h3>
          <p>
            {isZh
              ? "5 = 5分，10 = 10分，K = 10分（每副牌100分）。两副牌时闲家拿到 80 分即可上台做庄，每多 40 分多升一级；闲家若末轮抠底成功，底牌分数还会翻倍！"
              : "5 = 5 pts, 10 = 10 pts, K = 10 pts (100 pts/deck). With 2 decks, Attackers take over at 80+ pts (+1 level per extra 40 pts). Winning the final trick multiplies points hidden in the Kitty!"}
          </p>

          <h3>{isZh ? "4. 手机与电脑操作" : "4. Mobile & Desktop Controls"}</h3>
          <ul>
            <li>{isZh ? "点击手牌选中/取消选中，再点击底部按钮出牌、亮主或埋底。" : "Tap cards to select/deselect, then tap the bottom action button (Bid / Hide Kitty / Play)."}</li>
            <li>{isZh ? "也可以直接向上拖动选中的牌松手出牌！" : "You can also drag selected card(s) upward into the center arena to play!"}</li>
            <li>{isZh ? "支持添加 AaronAI 机器人随时单人练习。" : "Add AaronAI bots in New Match or the lobby to practice solo anytime."}</li>
          </ul>
        </article>
      )}
    </div>
  );
}
