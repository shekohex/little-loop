/**
 * Releases on a Play track, always with release notes.
 *
 *   node src/release.ts                                 show every track, its releases and notes
 *   node src/release.ts notes <track> [--apply]         put the repo's notes on that track's releases
 *   node src/release.ts promote <from> <to> [--draft] [--apply]
 *                                                       copy <from>'s newest release to <to>, with notes
 *   node src/release.ts upload <track> <file.aab> [--apply]
 *                                                       upload a build as a draft release, never live
 *   node src/release.ts rollout <track> [--percent N] [--priority 0-5] [--apply]
 *                                                       release that track's draft to its testers or
 *                                                       users; --percent stages it (production);
 *                                                       --priority 4 or 5 makes the app insist on the
 *                                                       update (it cannot be changed afterwards)
 *
 * Tracks: internal, alpha (closed testing), beta (open testing), production.
 * Notes come from fastlane/metadata/android/<locale>/changelogs/<versionCode>.txt, else
 * default.txt. docs/store/listing.md is their source (`pnpm run listing` writes them), so every
 * new version gets its notes there first. Without --apply nothing is sent.
 */
import { createReadStream, existsSync } from "node:fs";
import { resolve } from "node:path";
import { notesFor } from "./notes.ts";
import { appConfig, parseFlags, publisher, repoRoot, run } from "./play.ts";

const tracks = new Set(["internal", "alpha", "beta", "production"]);
// A closed track of your own, as in the Fastfile.
if (process.env.PLAY_CLOSED_TRACK) tracks.add(process.env.PLAY_CLOSED_TRACK);

const track = (name: string | undefined): string => {
  if (!name || !tracks.has(name))
    throw new Error(`track must be one of: ${[...tracks].join(", ")}`);
  return name;
};

/** `notesFor` says where each text came from; Play takes only the language and text. */
const releaseNotes = (code: string) =>
  notesFor(code).map(({ language, text }) => ({ language, text }));

/**
 * Commits the edit. Play sometimes refuses to send changes for review by itself and asks
 * for this flag instead; the changes then wait in Console, which suits a draft.
 */
const commit = async (
  api: ReturnType<typeof publisher>,
  params: { packageName: string; editId: string },
) => {
  try {
    await api.edits.commit(params);
  } catch (error) {
    if (!(error instanceof Error && /changesNotSentForReview/.test(error.message))) throw error;
    await api.edits.commit({ ...params, changesNotSentForReview: true });
    console.log("Play did not send this for review: do that from Console when you roll out.");
  }
};

const main = async () => {
  const flags = parseFlags(process.argv.slice(2));
  const [command, a, b] = flags.rest;
  const { name: version, packageName } = appConfig();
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
        releaseNotes: releaseNotes(r.versionCodes?.at(-1) ?? ""),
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
        releaseNotes: releaseNotes(newest.versionCodes.at(-1) as string),
        // Same build, same urgency.
        inAppUpdatePriority: newest.inAppUpdatePriority,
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
    } else if (command === "upload") {
      const to = track(a);
      // A relative path is taken from the repository root: pnpm runs this in its package.
      const file = resolve(repoRoot, b ?? "");
      if (!b?.endsWith(".aab") || !existsSync(file)) throw new Error(`no AAB at ${file}`);
      console.log(`${file} -> ${to}, as a draft`);
      if (!flags.apply) return console.log("DRY RUN: add --apply to send.");
      const bundle = await api.edits.bundles.upload({
        packageName,
        editId,
        media: { mimeType: "application/octet-stream", body: createReadStream(file) },
      });
      const code = String(bundle.data.versionCode);
      const draft = {
        name: `${version} (${code})`,
        versionCodes: [code],
        status: "draft",
        releaseNotes: releaseNotes(code),
      };
      // An update states the whole track, so what is already released there goes back in
      // unchanged; only an older draft is replaced.
      const current = await api.edits.tracks.get({ packageName, editId, track: to });
      const released = (current.data.releases ?? []).filter((r) => r.status !== "draft");
      await api.edits.tracks.update({
        packageName,
        editId,
        track: to,
        requestBody: { track: to, releases: [...released, draft] },
      });
      changed = true;
    } else if (command === "rollout") {
      const name = track(a);
      const current = await api.edits.tracks.get({ packageName, editId, track: name });
      const draft = (current.data.releases ?? []).find((r) => r.status === "draft");
      if (!draft?.versionCodes?.length) throw new Error(`${name} has no draft to roll out`);
      if (!draft.releaseNotes?.length) throw new Error(`the ${name} draft has no release notes`);
      const at = process.argv.indexOf("--percent");
      const percent = at >= 0 ? Number(process.argv[at + 1]) : 100;
      if (!(percent > 0 && percent <= 100)) throw new Error("--percent is 1 to 100");
      const rank = process.argv.indexOf("--priority");
      const priority = rank >= 0 ? Number(process.argv[rank + 1]) : draft.inAppUpdatePriority;
      if (priority != null && !(Number.isInteger(priority) && priority >= 0 && priority <= 5))
        throw new Error("--priority is 0 to 5");
      // The rolled-out release replaces what was live on the track; its notes stay as drafted.
      const release = {
        ...draft,
        inAppUpdatePriority: priority,
        ...(percent === 100
          ? { status: "completed" }
          : { status: "inProgress", userFraction: percent / 100 }),
      };
      console.log(
        `${name}: ${draft.name} [${draft.versionCodes.join(",")}] -> ${release.status} ${percent}%, update priority ${priority ?? 0}`,
      );
      for (const n of draft.releaseNotes) console.log(`  ${n.language}: ${n.text}`);
      if (!flags.apply) return console.log("DRY RUN: add --apply to send.");
      await api.edits.tracks.update({
        packageName,
        editId,
        track: name,
        requestBody: { track: name, releases: [release] },
      });
      changed = true;
    } else {
      throw new Error(
        `unknown command "${command}" (notes, promote, upload, rollout, or nothing to list)`,
      );
    }

    if (changed) {
      await commit(api, { packageName, editId });
      console.log("Committed.");
    }
  } finally {
    if (!changed) await api.edits.delete({ packageName, editId }).catch(() => {});
  }
};

await run(main);
