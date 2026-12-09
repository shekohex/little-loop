import { config } from "../config.ts";
import { defaultLocale, type Locale, locales } from "./ui.ts";

export type Page =
  | "home"
  | "privacy"
  | "self-hosting"
  | "lan-remote"
  | "pricing"
  | "roadmap"
  | "changelog";

const slugs: Record<Page, string> = {
  home: "",
  privacy: "privacy/",
  "self-hosting": "self-hosting/",
  "lan-remote": "lan-remote/",
  pricing: "pricing/",
  roadmap: "roadmap/",
  changelog: "changelog/",
};

/** Site-relative path of a page in a language: Arabic at the root, English under /en/. */
export function pagePath(locale: Locale, page: Page): string {
  const prefix = locale === defaultLocale ? "/" : `/${locale}/`;
  return `${prefix}${slugs[page]}`;
}

export const absoluteUrl = (path: string) => new URL(path, config.siteUrl).href;

export const otherLocale = (locale: Locale): Locale => (locale === "ar" ? "en" : "ar");

/** `hreflang` values: plain language codes, with Arabic standing for the Egyptian default. */
export const hreflang: Record<Locale, string> = { ar: "ar", en: "en" };

/** `og:locale` values need a region. */
export const ogLocale: Record<Locale, string> = { ar: "ar_EG", en: "en_US" };

/** Alternate links for a page: every language, and x-default pointing at the default one. */
export function alternates(page: Page): { hreflang: string; href: string }[] {
  return [
    ...locales.map((l) => ({ hreflang: hreflang[l], href: absoluteUrl(pagePath(l, page)) })),
    { hreflang: "x-default", href: absoluteUrl(pagePath(defaultLocale, page)) },
  ];
}

/** Where "privacy policy" links go: the URL registered for Play when set, otherwise this site. */
export const privacyHref = (locale: Locale) => config.privacyUrl || pagePath(locale, "privacy");
