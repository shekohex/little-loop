import { config } from "../config.ts";
import { defaultLocale, type Locale, locales } from "./ui.ts";

export type Page = "home" | "privacy" | "self-hosting" | "lan-remote";

const slugs: Record<Page, string> = {
  home: "",
  privacy: "privacy/",
  "self-hosting": "self-hosting/",
  "lan-remote": "lan-remote/",
};

/** Site-relative path of a page in a language: Arabic at the root, English under /en/. */
export function pagePath(locale: Locale, page: Page): string {
  const prefix = locale === defaultLocale ? "/" : `/${locale}/`;
  return `${prefix}${slugs[page]}`;
}

export const absoluteUrl = (path: string) => new URL(path, config.siteUrl).href;

export const otherLocale = (locale: Locale): Locale => (locale === "ar" ? "en" : "ar");

export const hreflang: Record<Locale, string> = { ar: "ar-EG", en: "en" };

/** Alternate links for a page: every language, and x-default pointing at the default one. */
export function alternates(page: Page): { hreflang: string; href: string }[] {
  return [
    ...locales.map((l) => ({ hreflang: hreflang[l], href: absoluteUrl(pagePath(l, page)) })),
    { hreflang: "x-default", href: absoluteUrl(pagePath(defaultLocale, page)) },
  ];
}

/** Where "privacy policy" links go: the URL registered for Play when set, otherwise this site. */
export const privacyHref = (locale: Locale) => config.privacyUrl || pagePath(locale, "privacy");
