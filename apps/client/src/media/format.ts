import type { Locale } from "@littleloop/i18n";

interface Labelled {
  readonly key?: string;
  readonly labels: { readonly "ar-EG"?: string | undefined; readonly en?: string | undefined };
}

export const albumLabel = (album: Labelled, locale: Locale) =>
  album.labels[locale] || album.labels.en || album.labels["ar-EG"] || album.key || "";

export const videoTitle = (
  video: {
    readonly title: string;
    readonly titles: { readonly "ar-EG"?: string | undefined; readonly en?: string | undefined };
  },
  locale: Locale,
) => video.titles[locale] || video.title;

export const duration = (milliseconds: number) => {
  const seconds = Math.round(milliseconds / 1000);
  const two = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return hours > 0
    ? `${hours}:${two(minutes)}:${two(seconds % 60)}`
    : `${minutes}:${two(seconds % 60)}`;
};

/** Keeps "129 MB" in that order inside an Arabic line. */
const isolated = (text: string) => `\u2068${text}\u2069`;

/** Sizes read the same in both languages, so the units stay Latin. */
export const bytes = (count: number) => {
  if (count < 1024) return isolated(`${count} B`);
  const units = ["KB", "MB", "GB"];
  let value = count / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return isolated(`${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`);
};

export const date = (at: number, locale: Locale) =>
  new Date(at).toLocaleDateString(locale === "ar-EG" ? "ar-EG-u-nu-latn" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
