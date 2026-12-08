import { I18nProvider } from "@lingui/react";
import { activateLocale, defaultLocale, direction, i18n, type Locale } from "@littleloop/i18n";
import type { Script } from "@littleloop/ui-tokens";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { applyDirection } from "./direction";
import { markChoiceUnsaved, readLocale, writeLocale } from "./storage";

interface LocaleState {
  readonly locale: Locale;
  readonly isRtl: boolean;
  readonly script: Script;
  /** A choice made here, which the adult's account should learn. */
  readonly setLocale: (locale: Locale) => void;
  /** The account's choice, taken as it is. */
  readonly adoptLocale: (locale: Locale) => void;
}

const LocaleContext = createContext<LocaleState | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setState] = useState<Locale>(() => {
    const initial = readLocale() ?? defaultLocale;
    activateLocale(initial);
    return initial;
  });

  useEffect(() => applyDirection(locale), [locale]);

  const adoptLocale = useCallback((next: Locale) => {
    activateLocale(next);
    writeLocale(next);
    setState(next);
  }, []);

  const setLocale = useCallback(
    (next: Locale) => {
      markChoiceUnsaved();
      adoptLocale(next);
    },
    [adoptLocale],
  );

  const isRtl = direction(locale) === "rtl";
  return (
    <LocaleContext.Provider
      value={{ locale, isRtl, script: isRtl ? "arabic" : "latin", setLocale, adoptLocale }}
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
