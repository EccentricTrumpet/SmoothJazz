import { useState } from "react";
import { Link } from "react-router-dom";
import { UIOptionsModal } from "../components";
import { getBasePath } from "../utils/basePath";
import { loadUIOptions, saveUIOptions, t, UIOptions } from "../utils/uiOptions";

export default function HomePage() {
  const base = getBasePath();
  const [uiOptions, setUiOptions] = useState<UIOptions>(() => loadUIOptions());
  const [showOptions, setShowOptions] = useState(false);

  const handleOptionsChange = (next: UIOptions) => {
    setUiOptions(next);
    saveUIOptions(next);
  };

  return (
    <div className="sj-page">
      <div className="sj-hero">
        <img
          src={`${base}/favicon.png`}
          alt={`SmoothJazz ${process.env.REACT_APP_VERSION || ""}`}
        />
        <h1 style={{ margin: 0 }}>升级 · SmoothJazz</h1>
        <p style={{ margin: 0, opacity: 0.8 }}>
          {uiOptions.language === "zh"
            ? "支持手机与电脑端畅玩升级（拖拉机），支持好友联机或人机对战。"
            : "Play Sheng Ji (Tractor) with friends or AaronAI on mobile & desktop."}
        </p>
      </div>
      <div className="sj-btn-grid">
        <Link role="button" to="/newMatch">{t(uiOptions.language, "newMatch")}</Link>
        <Link role="button" to="/joinMatch">{t(uiOptions.language, "joinMatch")}</Link>
        <Link role="button" className="contrast" to="/tutorial">{t(uiOptions.language, "tutorial")}</Link>
        <a
          role="button"
          className="secondary"
          href="https://en.wikipedia.org/wiki/Sheng_ji"
          target="_blank"
          rel="noreferrer"
        >
          {t(uiOptions.language, "rules")}
        </a>
        <button
          type="button"
          className="secondary outline"
          onClick={() => setShowOptions(true)}
        >
          ⚙ {t(uiOptions.language, "options")}
        </button>
      </div>
      {showOptions && (
        <UIOptionsModal
          options={uiOptions}
          onChange={handleOptionsChange}
          onClose={() => setShowOptions(false)}
        />
      )}
    </div>
  );
}
