/**
 * Release notes, in one place: the repo's changelog files, and the `## en` / `## ar`
 * sections a GitHub release body may use to override them.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { metadataRoot, repoRoot } from "./play.ts";

export interface Note {
  readonly language: string;
  readonly text: string;
}

export interface RepoNote extends Note {
  /** The changelog file the text came from, relative to the repository. */
  readonly source: string;
}

/** Play's limit, in characters. */
export const noteLimit = 500;

/** Heading in a release body -> the locale code Play (and fastlane) use. */
export const noteLocales = { en: "en-US", ar: "ar" } as const;

/** Play counts characters as people do, so code points and not UTF-16 units. */
export const characters = (text: string) => [...text].length;

/** Notes for one version code, one per locale that has a changelog. */
export const notesFor = (code: string): RepoNote[] =>
  readdirSync(metadataRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .flatMap((d) => {
      const dir = resolve(metadataRoot, d.name, "changelogs");
      const file = [`${code}.txt`, "default.txt"]
        .map((f) => resolve(dir, f))
        .find((f) => existsSync(f));
      if (!file) return [];
      const text = readFileSync(file, "utf8").trim();
      if (characters(text) > noteLimit)
        throw new Error(`${file}: Play allows ${noteLimit} characters, it has ${characters(text)}`);
      return text ? [{ language: d.name, text, source: relative(repoRoot, file) }] : [];
    });

/**
 * The `## en` and `## ar` sections of a release body; a section ends at the next
 * `#` or `##` heading. `undefined` when the body has neither heading (an ordinary
 * body, so the repo's notes apply). Once it has one, both must be there and fit.
 */
export const notesFromBody = (body: string): Note[] | undefined => {
  const sections = new Map<string, string[]>();
  let current: string[] | undefined;
  for (const line of body.replace(/<!--[\s\S]*?-->/g, "").split(/\r\n?|\n/)) {
    if (/^#{1,2}\s/.test(line)) {
      const language = /^##\s+(en|ar)\s*$/i.exec(line)?.[1]?.toLowerCase();
      current = undefined;
      if (language) {
        if (sections.has(language)) throw new Error(`The release body has "## ${language}" twice.`);
        current = [];
        sections.set(language, current);
      }
    } else current?.push(line);
  }
  if (sections.size === 0) return undefined;

  return Object.entries(noteLocales).map(([heading, language]) => {
    const text = sections.get(heading)?.join("\n").trim();
    if (!text)
      throw new Error(
        `The release body has no text under "## ${heading}". Give both "## en" and "## ar", ` +
          "or neither to use the repo's notes.",
      );
    if (characters(text) > noteLimit)
      throw new Error(
        `The "## ${heading}" notes in the release body are ${characters(text)} characters; ` +
          `Play allows ${noteLimit}.`,
      );
    return { language, text };
  });
};
