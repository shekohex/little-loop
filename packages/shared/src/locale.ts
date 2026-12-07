/**
 * Kept free of dependencies so the client can import it without pulling the
 * schema and HTTP API runtime into its bundle.
 */
export const locales = ["ar-EG", "en"] as const;

/** UI languages. Independent of the language spoken in a video. */
export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = "ar-EG";
