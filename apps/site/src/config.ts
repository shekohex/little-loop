/**
 * Everything on the site that is the owner's to fill in. Defaults are the decided
 * public values. An empty string means "not decided yet": the page leaves that
 * optional field out instead of showing a placeholder or inventing a value.
 * Nothing here is secret; it all ends up in public HTML.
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
  /** General contact (footer, Organization data). */
  contactEmail: string;
  /** Support address (Organization data). */
  supportEmail: string;
  /** Where beta sign-up mail goes. */
  betaEmail: string;
  /** Where in-app feedback goes (it is the address the app uses). */
  feedbackEmail: string;
  /** Google Group testers join to get the closed beta. */
  betaGroupUrl: string;
  betaTestUrl: string;
  /** Public source repository. Empty while it is private: nothing links to it. */
  repoUrl: string;
  /** The household unlock price, as shown to people. Take it from Play Console. */
  price: Localized;
  /** Price as a number and currency, for structured data. Keep in step with `price`. */
  priceValue: { amount: string; currency: string };
  /** Public privacy-policy URL registered in Play Console. Empty: the policy page of this site. */
  privacyUrl: string;
  /** Values that fill the privacy policy. Empty optional ones are left out or worded generally. */
  policy: {
    legalEntity: string;
    postalAddress: string;
    /** ISO date (2026-12-09) formats per language; any other text is shown as it is. */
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
  siteUrl: env("SITE_URL", "https://littleloop.page"),
  // SITE_DOMAIN: "littleloop.page", the site's own zone.
  domain: env("SITE_DOMAIN"),
  contactEmail: env("SITE_CONTACT_EMAIL", "hello@littleloop.page"),
  supportEmail: env("SITE_SUPPORT_EMAIL", "support@littleloop.page"),
  betaEmail: env("SITE_BETA_EMAIL", "beta@littleloop.page"),
  feedbackEmail: env("SITE_FEEDBACK_EMAIL", "feedback@littleloop.page"),
  betaGroupUrl: env("SITE_BETA_GROUP_URL", "https://groups.google.com/g/littleloop-beta"),
  // Play's tester opt-in page. Works only for members of the beta group.
  betaTestUrl: env(
    "SITE_BETA_TEST_URL",
    "https://play.google.com/apps/testing/me.shadykhalifa.littleloop",
  ),
  repoUrl: env("SITE_REPO_URL", "https://github.com/shekohex/little-loop"),
  // Launch price in Egypt, from docs/market-screening.md. Confirm in Play Console.
  price: { ar: env("SITE_PRICE_AR", "199.99 جنيه"), en: env("SITE_PRICE_EN", "EGP 199.99") },
  priceValue: {
    amount: env("SITE_PRICE_AMOUNT", "199.99"),
    currency: env("SITE_PRICE_CURRENCY", "EGP"),
  },
  privacyUrl: env("SITE_PRIVACY_URL"),
  policy: {
    // Still the owner's to provide: SITE_LEGAL_ENTITY, SITE_POSTAL_ADDRESS.
    legalEntity: env("SITE_LEGAL_ENTITY"),
    postalAddress: env("SITE_POSTAL_ADDRESS"),
    effectiveDate: env("SITE_EFFECTIVE_DATE", "2026-12-09"),
    privacyEmail: env("SITE_PRIVACY_EMAIL", "privacy@littleloop.page"),
    orderRecordRetention: env("SITE_ORDER_RETENTION"),
    supportRetention: env("SITE_SUPPORT_RETENTION"),
    accountDeletionUrl: env("SITE_ACCOUNT_DELETION_URL"),
  },
};

/**
 * The site links to Google Play only through its own `/play` path. Where that goes is
 * `public/_redirects`, so the target changes in one place (a 302, never cached for good).
 */
export const playPath = "/play";
