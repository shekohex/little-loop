/**
 * Turns docs/store/listing.md (the one source of truth for the listing text) into
 * fastlane's metadata folders, and checks Play's length limits.
 *
 *   node src/listing.ts           write fastlane/metadata/android/<locale>/
 *   node src/listing.ts --check   change nothing; exit 1 on drift or a limit break
 *
 * Per locale it writes `title.txt`, `short_description.txt`, `full_description.txt` and
 * `changelogs/default.txt` (what `supply` uses for a release with no `<versionCode>.txt`).
 * Play has one Arabic code, `ar`: the Egyptian copy is the `ar` listing.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { metadataRoot, parseFlags, repoRoot, run } from "./play.ts";

/** Play's limits, in characters: https://support.google.com/googleplay/android-developer/answer/9859152 */
export const limits = { title: 30, short: 80, full: 4000, releaseNotes: 500 } as const;

/** Heading suffix in listing.md -> the locale code Play (and fastlane) use. */
const locales: Record<string, string> = { "ar-EG": "ar", en: "en-US" };

interface Listing {
  readonly title: string;
  readonly short: string;
  readonly full: string;
  readonly releaseNotes: string;
}

const source = resolve(repoRoot, "docs/store/listing.md");

const parse = (markdown: string): Map<string, Listing> => {
  const found = new Map<string, Listing>();
  for (const section of markdown.split(/^## /m).slice(1)) {
    const heading = section.split("\n", 1)[0] ?? "";
    const code = Object.keys(locales).find((key) => heading.trimEnd().endsWith(`· ${key}`));
    if (!code) continue;
    const blocks = [...section.matchAll(/^```text\n([\s\S]*?)\n```$/gm)].map((m) => m[1] ?? "");
    const [title, short, full, releaseNotes] = blocks;
    if (blocks.length !== 4 || !title || !short || !full || !releaseNotes) {
      throw new Error(
        `${source}: the "${heading.trim()}" section needs four \`\`\`text blocks (title, short ` +
          `description, full description, release notes); it has ${blocks.length}.`,
      );
    }
    found.set(locales[code] as string, { title, short, full, releaseNotes });
  }
  for (const wanted of Object.values(locales)) {
    if (!found.has(wanted)) throw new Error(`${source} has no section for ${wanted}.`);
  }
  return found;
};

/** Play counts characters as people do, so code points and not UTF-16 units. */
const length = (text: string) => [...text].length;

const files = (listing: Listing): Record<string, string> => ({
  "title.txt": listing.title,
  "short_description.txt": listing.short,
  "full_description.txt": listing.full,
  "changelogs/default.txt": listing.releaseNotes,
});

const bounds: Record<string, number> = {
  "title.txt": limits.title,
  "short_description.txt": limits.short,
  "full_description.txt": limits.full,
  "changelogs/default.txt": limits.releaseNotes,
};

const main = async () => {
  const flags = parseFlags(process.argv.slice(2));
  const check = flags.has("check");
  const problems: string[] = [];
  const listings = parse(readFileSync(source, "utf8"));

  for (const [locale, listing] of listings) {
    for (const [name, text] of Object.entries(files(listing))) {
      const path = resolve(metadataRoot, locale, name);
      const used = length(text);
      const max = bounds[name] as number;
      console.log(`${locale}/${name}: ${used}/${max}`);
      if (used > max) problems.push(`${locale}/${name} is ${used} characters; Play allows ${max}.`);
      const wanted = `${text}\n`;
      if (check) {
        if (!existsSync(path) || readFileSync(path, "utf8") !== wanted) {
          problems.push(
            `${locale}/${name} is out of date. Run: pnpm --filter @littleloop/play-release run listing`,
          );
        }
      } else {
        mkdirSync(resolve(path, ".."), { recursive: true });
        writeFileSync(path, wanted);
      }
    }
  }

  if (problems.length > 0) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  console.log(check ? "The generated listing matches docs/store/listing.md." : "Listing written.");
};

await run(main);
