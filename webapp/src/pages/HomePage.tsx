import { Link } from "react-router-dom";
import { getBasePath } from "../utils/basePath";

export default function HomePage() {
  const base = getBasePath();
  return (
    <div className="sj-page">
      <div className="sj-hero">
        <img
          src={`${base}/favicon.png`}
          alt={`SmoothJazz ${process.env.REACT_APP_VERSION || ""}`}
        />
        <h1 style={{ margin: 0 }}>升级 · SmoothJazz</h1>
        <p style={{ margin: 0, opacity: 0.8 }}>
          Play Sheng Ji (Tractor) with friends or AaronAI on mobile &amp; desktop.
        </p>
      </div>
      <div className="sj-btn-grid">
        <Link role="button" to="/newMatch">New Match</Link>
        <Link role="button" to="/joinMatch">Join Match</Link>
        <a
          role="button"
          className="secondary"
          href="https://en.wikipedia.org/wiki/Sheng_ji"
          target="_blank"
          rel="noreferrer"
        >
          Rules
        </a>
      </div>
    </div>
  );
}
