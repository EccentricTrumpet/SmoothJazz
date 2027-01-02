import { FC } from "react";
import {
  AnimationSpeed,
  CardBackStyle,
  CardSizeMode,
  DeckStyle,
  Language,
  ThemeMode,
  UIOptions,
} from "../utils/uiOptions";

interface UIOptionsModalProps {
  options: UIOptions;
  onChange: (next: UIOptions) => void;
  onClose: () => void;
}

export const UIOptionsModal: FC<UIOptionsModalProps> = ({
  options,
  onChange,
  onClose,
}) => {
  const isZh = options.language === "zh";

  const update = <K extends keyof UIOptions>(key: K, val: UIOptions[K]) => {
    onChange({ ...options, [key]: val });
  };

  return (
    <div className="sj-modal-backdrop" onClick={onClose}>
      <div className="sj-modal" onClick={(e) => e.stopPropagation()} data-testid="ui-options-modal">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <h3 style={{ margin: 0 }}>{isZh ? "界面设置 · UI Options" : "UI Options"}</h3>
          <button type="button" className="sj-icon-btn" onClick={onClose}>✕</button>
        </div>

        <label htmlFor="ui-lang">
          {isZh ? "语言 (Language)" : "Language"}
          <select
            id="ui-lang"
            value={options.language}
            onChange={(e) => update("language", e.target.value as Language)}
          >
            <option value="en">English</option>
            <option value="zh">简体中文 (Chinese)</option>
          </select>
        </label>

        <label htmlFor="ui-theme">
          {isZh ? "主题模式 (Theme)" : "Theme"}
          <select
            id="ui-theme"
            value={options.theme}
            onChange={(e) => update("theme", e.target.value as ThemeMode)}
          >
            <option value="dark">{isZh ? "深色模式 (Dark)" : "Dark Mode"}</option>
            <option value="light">{isZh ? "浅色模式 (Light)" : "Light Mode"}</option>
          </select>
        </label>

        <label htmlFor="ui-speed">
          {isZh ? "动画速度 (Animation Speed)" : "Animation Speed"}
          <select
            id="ui-speed"
            value={options.animationSpeed}
            onChange={(e) => update("animationSpeed", e.target.value as AnimationSpeed)}
          >
            <option value="slow">{isZh ? "慢速 (Slow)" : "Slow"}</option>
            <option value="normal">{isZh ? "正常 (Normal)" : "Normal"}</option>
            <option value="fast">{isZh ? "快速 (Fast)" : "Fast"}</option>
            <option value="instant">{isZh ? "瞬间 (Instant)" : "Instant"}</option>
          </select>
        </label>

        <label htmlFor="ui-back">
          {isZh ? "牌背样式 (Card Back)" : "Card Back"}
          <select
            id="ui-back"
            value={options.cardBack}
            onChange={(e) => update("cardBack", e.target.value as CardBackStyle)}
          >
            <option value="red">{isZh ? "经典红 (Classic Red)" : "Classic Red"}</option>
            <option value="blue">{isZh ? "皇家蓝 (Royal Blue)" : "Royal Blue"}</option>
            <option value="emerald">{isZh ? "翡翠绿 (Emerald)" : "Emerald"}</option>
            <option value="gold">{isZh ? "流光金 (Gold)" : "Gold"}</option>
          </select>
        </label>

        <label htmlFor="ui-deck-style">
          {isZh ? "牌面风格 (Deck Style)" : "Deck Style"}
          <select
            id="ui-deck-style"
            value={options.deckStyle}
            onChange={(e) => update("deckStyle", e.target.value as DeckStyle)}
          >
            <option value="high-contrast">{isZh ? "四色大字牌 (推荐 · 4-Color)" : "4-Color Jumbo (Recommended)"}</option>
            <option value="classic">{isZh ? "经典红黑牌 (Classic 2-Color)" : "Classic 2-Color Jumbo"}</option>
          </select>
        </label>

        <label htmlFor="ui-card-size">
          {isZh ? "桌面牌面尺寸 (Card Size)" : "Card Size (Desktop)"}
          <select
            id="ui-card-size"
            value={options.cardSize}
            onChange={(e) => update("cardSize", e.target.value as CardSizeMode)}
          >
            <option value="normal">{isZh ? "标准 (Normal)" : "Normal"}</option>
            <option value="large">{isZh ? "大号清晰 (推荐 · Large)" : "Large (Recommended)"}</option>
            <option value="xlarge">{isZh ? "超大号 (Extra Large)" : "Extra Large"}</option>
          </select>
        </label>

        <label htmlFor="ui-fanout">
          <input
            type="checkbox"
            role="switch"
            id="ui-fanout"
            checked={options.fanOut}
            onChange={(e) => update("fanOut", e.target.checked)}
          />
          {isZh ? "扇形展开手牌 (Arc Fanout)" : "Arc fanout hand layout"}
        </label>

        <label htmlFor="ui-dockzoom">
          <input
            type="checkbox"
            role="switch"
            id="ui-dockzoom"
            checked={options.dockZoom}
            onChange={(e) => update("dockZoom", e.target.checked)}
          />
          {isZh ? "悬停放大效果 (Dock Magnification)" : "Dock-style hover magnification"}
        </label>

        <label htmlFor="ui-auto-suggest">
          <input
            type="checkbox"
            role="switch"
            id="ui-auto-suggest"
            checked={options.autoSuggestPlay}
            onChange={(e) => update("autoSuggestPlay", e.target.checked)}
          />
          {isZh
            ? "自动提示选牌（自动选中推荐牌，直接点出牌）"
            : "Auto-Hint (auto-select suggested cards — just click Play)"}
        </label>

        <label htmlFor="ui-sound">
          <input
            type="checkbox"
            role="switch"
            id="ui-sound"
            checked={options.soundEnabled}
            onChange={(e) => update("soundEnabled", e.target.checked)}
          />
          {isZh ? "游戏音效 (Sound Effects)" : "Sound effects"}
        </label>

        <label htmlFor="ui-double-tap">
          <input
            type="checkbox"
            role="switch"
            id="ui-double-tap"
            checked={options.quickDoubleTap}
            onChange={(e) => update("quickDoubleTap", e.target.checked)}
          />
          {isZh ? "双击手牌快速出牌 (Double-Tap Quick-Play)" : "Double-click / double-tap card to Quick-Play"}
        </label>

        <button type="button" className="sj-action-btn" style={{ width: "100%", marginTop: 8 }} onClick={onClose}>
          {isZh ? "完成" : "Done"}
        </button>
      </div>
    </div>
  );
};
