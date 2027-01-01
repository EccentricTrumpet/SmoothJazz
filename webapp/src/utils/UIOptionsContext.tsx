import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  applyTheme,
  Language,
  loadUIOptions,
  saveUIOptions,
  t as translate,
  UIOptions,
} from "./uiOptions";

interface UIOptionsContextValue {
  options: UIOptions;
  setOptions: (next: UIOptions) => void;
  toggleLanguage: () => void;
  lang: Language;
  tr: (key: string) => string;
}

const UIOptionsContext = createContext<UIOptionsContextValue | null>(null);

export const UIOptionsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [options, setOptionsState] = useState<UIOptions>(() => loadUIOptions());

  useEffect(() => {
    applyTheme(options.theme);
  }, [options.theme]);

  const setOptions = useCallback((next: UIOptions) => {
    setOptionsState(next);
    saveUIOptions(next);
  }, []);

  const toggleLanguage = useCallback(() => {
    setOptionsState((prev) => {
      const next: UIOptions = {
        ...prev,
        language: prev.language === "en" ? "zh" : "en",
      };
      saveUIOptions(next);
      return next;
    });
  }, []);

  const tr = useCallback((key: string) => translate(options.language, key), [options.language]);

  return (
    <UIOptionsContext.Provider
      value={{ options, setOptions, toggleLanguage, lang: options.language, tr }}
    >
      {children}
    </UIOptionsContext.Provider>
  );
};

export function useUIOptions(): UIOptionsContextValue {
  const ctx = useContext(UIOptionsContext);
  if (!ctx) {
    const opts = loadUIOptions();
    return {
      options: opts,
      setOptions: saveUIOptions,
      toggleLanguage: () => {},
      lang: opts.language,
      tr: (k: string) => translate(opts.language, k),
    };
  }
  return ctx;
}
