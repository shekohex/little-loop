/**
 * Ratings and parent quotes, read from `src/content/social/*.yaml`. Both lists are empty
 * until the owner adds real data, and then nothing renders.
 *
 * Invented sample data (`src/content/social-sample/`) is read only by the dev server and only
 * when `SITE_SAMPLE_SOCIAL=1`, so previews and screenshots can show the components. A build,
 * and so a deploy, never reads it.
 */
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "astro/zod";
import { parse } from "yaml";
import type { Locale } from "./i18n/ui.ts";

const ratingSchema = z.object({
  store: z.enum(["google-play", "app-store"]),
  score: z.number().min(0).max(5),
  count: z.number().int().min(1),
  url: z.string().optional(),
});
const quoteSchema = z.object({
  lang: z.enum(["ar", "en"]),
  text: z.string().min(1),
  name: z.string().min(1),
  source: z.string().optional(),
});

const useSample = () => import.meta.env.DEV && process.env.SITE_SAMPLE_SOCIAL === "1";

async function readList<T>(name: string, schema: z.ZodType<T>): Promise<T[]> {
  // The site's own root: `astro build` and `astro dev` both run from apps/site.
  const dir = useSample() ? "src/content/social-sample" : "src/content/social";
  const parsed: unknown = parse(await readFile(resolve(process.cwd(), dir, name), "utf8"));
  return Array.isArray(parsed) ? parsed.map((item) => schema.parse(item)) : [];
}

export async function getRatings() {
  const order = ["google-play", "app-store"];
  return (await readList("ratings.yaml", ratingSchema)).sort(
    (a, b) => order.indexOf(a.store) - order.indexOf(b.store),
  );
}

/** Quotes in the page's language. A language with none shows nothing: no machine translation. */
export async function getQuotes(locale: Locale) {
  return (await readList("quotes.yaml", quoteSchema)).filter((q) => q.lang === locale);
}
