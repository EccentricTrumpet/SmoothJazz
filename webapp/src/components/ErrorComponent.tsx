import { motion } from "framer-motion";
import { FC, useEffect } from "react";
import { ErrorState } from "../abstractions/states";
import { translateServerError } from "../utils/uiOptions";
import { useUIOptions } from "../utils/UIOptionsContext";

interface Inputs { error: ErrorState; onClose: () => void; }
export const Error: FC<Inputs> = ({ error, onClose }) => {
  const { lang, tr } = useUIOptions();
  const translated = translateServerError(lang, error.title, error.message);

  // Close on Escape and auto-dismiss after 5 seconds
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', esc);
    const timer = window.setTimeout(onClose, 5000);
    return () => {
      document.removeEventListener('keydown', esc);
      window.clearTimeout(timer);
    };
  }, [onClose]);

  return (
    <motion.div
      role="alert"
      data-testid="error-banner"
      initial={{ y: -32, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: -24, opacity: 0 }}
      transition={{ duration: 0.18 }}
      style={{
        position: "fixed",
        top: 128,
        left: 0,
        right: 0,
        margin: "0 auto",
        zIndex: 250,
        width: "min(440px, 92vw)",
        background: "linear-gradient(135deg, #b91c1c, #991b1b)",
        color: "#ffffff",
        border: "2px solid #fca5a5",
        borderRadius: 14,
        padding: "12px 14px",
        boxShadow: "0 12px 32px rgba(0, 0, 0, 0.55)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
      }}
    >
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 800, fontSize: "0.95rem", lineHeight: 1.25 }}>
          ⚠ {translated.title}
        </div>
        <div style={{ fontSize: "0.85rem", opacity: 0.95, marginTop: 2, lineHeight: 1.3 }}>
          {translated.message}
        </div>
      </div>
      <button
        type="button"
        data-testid="error-close-btn"
        onClick={onClose}
        style={{
          margin: 0,
          padding: "6px 12px",
          width: "auto",
          flex: "0 0 auto",
          borderRadius: 8,
          background: "rgba(255, 255, 255, 0.2)",
          border: "1px solid rgba(255, 255, 255, 0.45)",
          color: "#ffffff",
          fontWeight: 700,
          fontSize: "0.82rem",
          cursor: "pointer",
        }}
      >
        {tr("close")}
      </button>
    </motion.div>
  );
};
