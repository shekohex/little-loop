/**
 * Releases on a Play track, always with release notes.
 *
 *   node src/release.ts                                 show every track, its releases and notes
 *   node src/release.ts notes <track> [--apply]         put the repo's notes on that track's releases
 *   node src/release.ts promote <from> <to> [--draft] [--apply]
 *                                                       copy <from>'s newest release to <to>, with notes
 *
 * Tracks: internal, alpha (closed testing), beta (open testing), production.
 * Notes come from fastlane/metadata/android/<locale>/changelogs/<versionCode>.txt, else
 * default.txt. docs/store/listing.md is their source (`pnpm run listing` writes them), so every
 * new version gets its notes there first. Without --apply nothing is sent.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { appConfig, metadataRoot, parseFlags, publisher, run } from "./play.ts";

const tracks = new Set(["internal", "alpha", "beta", "production"]);

interface Note {
  readonly language: string;
  readonly text: string;
}

/** Notes for one version code, one per locale that has a changelog. */
export const notesFor = (code: string): Note[] =>
  readdirSync(metadataRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .flatMap((d) => {
      const dir = resolve(metadataRoot, d.name, "changelogs");
      const file = [`${code}.txt`, "default.txt"]
        .map((f) => resolve(dir, f))
        .find((f) => existsSync(f));
      if (!file) return [];
      const text = readFileSync(file, "utf8").trim();
      if (text.length > 500)
        throw new Error(`${file}: Play allows 500 characters, it has ${text.length}`);
      return text ? [{ language: d.name, text }] : [];
    });

const track = (name: string | undefined): string => {
  if (!name || !tracks.has(name))
    throw new Error(`track must be one of: ${[...tracks].join(", ")}`);
  return name;
};

const main = async () => {
  const flags = parseFlags(process.argv.slice(2));
  const [command, a, b] = flags.rest;
  const { packageName } = appConfig();
  const api = publisher();
  const edit = await api.edits.insert({ packageName });
  const editId = edit.data.id as string;
  let changed = false;
  try {
    if (!command) {
      const list = await api.edits.tracks.list({ packageName, editId });
      for (const t of list.data.tracks ?? []) {
        console.log(`${t.track}:${t.releases?.length ? "" : " (empty)"}`);
        for (const r of t.releases ?? []) {
          console.log(`  ${r.name} [${r.versionCodes?.join(",")}] ${r.status}`);
          for (const n of r.releaseNotes ?? []) console.log(`    ${n.language}: ${n.text}`);
          if (!r.releaseNotes?.length) console.log("    (no release notes)");
        }
      }
      return;
    }

    if (command === "notes") {
      const name = track(a);
      const current = await api.edits.tracks.get({ packageName, editId, track: name });
      const releases = (current.data.releases ?? []).map((r) => ({
        ...r,
        releaseNotes: notesFor(r.versionCodes?.at(-1) ?? ""),
      }));
      if (releases.length === 0) throw new Error(`${name} has no releases`);
      for (const r of releases) {
        console.log(`${name}: ${r.name} [${r.versionCodes?.join(",")}] ${r.status}`);
        for (const n of r.releaseNotes) console.log(`  ${n.language}: ${n.text}`);
      }
      if (!flags.apply) return console.log("DRY RUN: add --apply to send.");
      await api.edits.tracks.update({
        packageName,
        editId,
        track: name,
        requestBody: { track: name, releases },
      });
      changed = true;
    } else if (command === "promote") {
      const from = track(a);
      const to = track(b);
      const source = await api.edits.tracks.get({ packageName, editId, track: from });
      const newest = (source.data.releases ?? []).find((r) => r.status !== "halted");
      if (!newest?.versionCodes?.length) throw new Error(`${from} has no release to promote`);
      const release = {
        name: newest.name,
        versionCodes: newest.versionCodes,
        status: flags.has("draft") ? "draft" : "completed",
        releaseNotes: notesFor(newest.versionCodes.at(-1) as string),
      };
      console.log(
        `${from} -> ${to}: ${release.name} [${release.versionCodes.join(",")}] ${release.status}`,
      );
      for (const n of release.releaseNotes) console.log(`  ${n.language}: ${n.text}`);
      if (!flags.apply) return console.log("DRY RUN: add --apply to send.");
      await api.edits.tracks.update({
        packageName,
        editId,
        track: to,
        requestBody: { track: to, releases: [release] },
      });
      changed = true;
    } else {
      throw new Error(`unknown command "${command}" (notes, promote, or nothing to list)`);
    }

    if (changed) {
      await api.edits.commit({ packageName, editId });
      console.log("Committed.");
    }
  } finally {
    if (!changed) await api.edits.delete({ packageName, editId }).catch(() => {});
  }
};

await run(main);
