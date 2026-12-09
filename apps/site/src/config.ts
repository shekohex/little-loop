/**
 * Everything on the site that is the owner's to fill in. An empty string means
 * "not decided yet": the page shows a clearly marked placeholder instead of a
 * made-up value. Nothing here is secret; it all ends up in public HTML.
 *
 * Environment overrides (read at build time) are listed next to each field, so a
 * deploy can set them without editing this file.
 */

export type Localized = { ar: string; en: string };

export interface SiteConfig {
  /** Public origin the site is served from. Used for canonical URLs, hreflang and the sitemap. */
  siteUrl: string;
  /** Custom domain for the deploy. Empty: the site gets its workers.dev address. See alchemy.run.ts. */
  domain: string;
  /** General and support contact. */
  contactEmail: string;
  /** Where beta sign-up mail goes. */
  betaEmail: string;
  /** Public source repository. Confirm it can be shared before filling this in. */
  repoUrl: string;
  /** Google Play listing, once it exists. */
  playUrl: string;
  /** The household unlock price, as shown to people. Take it from Play Console. */
  price: Localized;
  /** Public privacy-policy URL registered in Play Console. Empty: the policy page of this site. */
  privacyUrl: string;
  /** Values that replace the highlighted placeholders in the privacy policy once known. */
  policy: {
    legalEntity: string;
    postalAddress: string;
    effectiveDate: string;
    privacyEmail: string;
    orderRecordRetention: string;
    supportRetention: string;
    accountDeletionUrl: string;
  };
}

const env = (name: string, fallback = ""): string => process.env[name]?.trim() || fallback;

export const config: SiteConfig = {
  // SITE_URL
  siteUrl: env("SITE_URL", "https://littleloop.0iq.xyz"),
  // SITE_DOMAIN: e.g. "littleloop.0iq.xyz", a subdomain of the zone the server already uses.
  domain: env("SITE_DOMAIN"),
  contactEmail: env("SITE_CONTACT_EMAIL"),
  betaEmail: env("SITE_BETA_EMAIL"),
  repoUrl: env("SITE_REPO_URL"),
  playUrl: env("SITE_PLAY_URL"),
  // Launch price in Egypt, from docs/market-screening.md. Confirm in Play Console.
  price: { ar: env("SITE_PRICE_AR", "199.99 جنيه"), en: env("SITE_PRICE_EN", "EGP 199.99") },
  privacyUrl: env("SITE_PRIVACY_URL"),
  policy: {
    legalEntity: env("SITE_LEGAL_ENTITY"),
    postalAddress: env("SITE_POSTAL_ADDRESS"),
    effectiveDate: env("SITE_EFFECTIVE_DATE"),
    privacyEmail: env("SITE_PRIVACY_EMAIL"),
    orderRecordRetention: env("SITE_ORDER_RETENTION"),
    supportRetention: env("SITE_SUPPORT_RETENTION"),
    accountDeletionUrl: env("SITE_ACCOUNT_DELETION_URL"),
  },
};

/** Fallback shown where a mailto address is still missing. */
export const placeholderEmail = (kind: "beta" | "contact") =>
  kind === "beta" ? "beta@littleloop.invalid" : "hello@littleloop.invalid";

export const betaEmail = () => config.betaEmail || placeholderEmail("beta");
export const betaIsPlaceholder = () => !config.betaEmail;
