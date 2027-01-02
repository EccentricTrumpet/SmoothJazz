import { useState } from "react";
import { Link } from "react-router-dom";
import { StatsModal, UIOptionsModal } from "../components";
import { getBasePath } from "../utils/basePath";
import { useUIOptions } from "../utils/UIOptionsContext";

export default function HomePage() {
  const base = getBasePath();
  const { options, setOptions, toggleLanguage, lang, tr } = useUIOptions();
  const [showOptions, setShowOptions] = useState(false);
  const [showStats, setShowStats] = useState(false);

  return (
    <div className="sj-page">
      <div className="sj-topbar">
        <span style={{ fontWeight: 700, opacity: 0.85 }}>升级 · SmoothJazz</span>
        <div className="sj-topbar-actions">
          <button
            type="button"
            className="secondary outline sj-lang-btn"
            onClick={toggleLanguage}
            data-testid="lang-toggle"
          >
            {lang === "en" ? "中文" : "EN"}
          </button>
          <button
            type="button"
            className="secondary outline sj-lang-btn"
            onClick={() => setShowOptions(true)}
            aria-label={tr("options")}
          >
            ⚙
          </button>
        </div>
      </div>

      <div className="sj-hero">
        <img
          src={`${base}/favicon.png`}
          alt={`SmoothJazz ${process.env.REACT_APP_VERSION || ""}`}
        />
        <h1 style={{ margin: 0 }}>升级 · SmoothJazz</h1>
        <p style={{ margin: 0, opacity: 0.82 }}>{tr("appSubtitle")}</p>
      </div>

      <div className="sj-btn-grid">
        <Link role="button" to="/newMatch">{tr("newMatch")}</Link>
        <Link role="button" to="/joinMatch">{tr("joinMatch")}</Link>
        <Link role="button" className="contrast" to="/tutorial">{tr("tutorial")}</Link>
        <a
          role="button"
          className="secondary"
          href={lang === "zh" ? "https://zh.wikipedia.org/wiki/%E5%8D%87%E7%BA%A7_(%E6%89%91%E5%85%8B%E7%89%8C)" : "https://en.wikipedia.org/wiki/Sheng_ji"}
          target="_blank"
          rel="noreferrer"
        >
          {tr("rules")}
        </a>
        <button
          type="button"
          className="secondary outline"
          data-testid="home-stats-btn"
          onClick={() => setShowStats(true)}
        >
          📊 {tr("statsBtn")}
        </button>
        <button
          type="button"
          className="secondary outline"
          onClick={() => setShowOptions(true)}
        >
          ⚙ {tr("options")}
        </button>
      </div>

      {showStats && <StatsModal onClose={() => setShowStats(false)} />}

      {showOptions && (
        <UIOptionsModal
          options={options}
          onChange={setOptions}
          onClose={() => setShowOptions(false)}
        />
      )}
    </div>
  );
}
