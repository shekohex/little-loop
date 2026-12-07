import { I18nProvider } from "@lingui/react";
import { activateLocale, defaultLocale, direction, i18n, type Locale } from "@littleloop/i18n";
import type { Script } from "@littleloop/ui-tokens";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { readLocale, writeLocale } from "./storage.ts";

interface LocaleState {
  readonly locale: Locale;
  readonly isRtl: boolean;
  readonly script: Script;
  readonly setLocale: (locale: Locale) => void;
}

const LocaleContext = createContext<LocaleState | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setState] = useState<Locale>(() => {
    const initial = readLocale() ?? defaultLocale;
    activateLocale(initial);
    return initial;
  });

  // On web the document direction mirrors the whole layout.
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.lang = locale;
    document.documentElement.dir = direction(locale);
  }, [locale]);

  const setLocale = (next: Locale) => {
    activateLocale(next);
    writeLocale(next);
    setState(next);
  };

  const isRtl = direction(locale) === "rtl";
  return (
    <LocaleContext.Provider
      value={{ locale, isRtl, script: isRtl ? "arabic" : "latin", setLocale }}
    >
      <I18nProvider i18n={i18n}>{children}</I18nProvider>
    </LocaleContext.Provider>
  );
}

export const useLocale = () => {
  const state = useContext(LocaleContext);
  if (!state) throw new Error("useLocale outside LocaleProvider");
  return state;
};
