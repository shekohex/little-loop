/**
 * What must be true before a release is built and uploaded. Changes nothing on Play:
 * it reads one edit and deletes it.
 *
 *   node src/preflight.ts [--write]
 *
 * RELEASE_TAG    the GitHub release's tag; must be v<version in app.json>. Unset: not checked.
 * RELEASE_BODY   its text; `## en` and `## ar` sections replace the repo's notes.
 * RELEASE_TRACK  where it will go, for the report only.
 *
 * `--write` puts the body's notes in changelogs/<versionCode>.txt, which the upload then
 * reads (CI's checkout only; they are not committed). The report goes to stdout and,
 * in GitHub Actions, to the job summary. Exits 1 if anything is wrong.
 */
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { type Note, noteLocales, notesFor, notesFromBody } from "./notes.ts";
import { appConfig, metadataRoot, parseFlags, publisher, run } from "./play.ts";

/** The highest version code Play has seen: on any track, or uploaded and on none. */
const highestOnPlay = async (packageName: string): Promise<number> => {
  const api = publisher();
  const edit = await api.edits.insert({ packageName });
  const editId = edit.data.id as string;
  try {
    const params = { packageName, editId };
    const [tracks, bundles, apks] = await Promise.all([
      api.edits.tracks.list(params),
      api.edits.bundles.list(params),
      api.edits.apks.list(params),
    ]);
    const codes = [
      ...(tracks.data.tracks ?? []).flatMap((t) =>
        (t.releases ?? []).flatMap((r) => r.versionCodes ?? []),
      ),
      ...(bundles.data.bundles ?? []).map((b) => b.versionCode),
      ...(apks.data.apks ?? []).map((a) => a.versionCode),
    ];
    return Math.max(0, ...codes.map(Number));
  } finally {
    await api.edits.delete({ packageName, editId }).catch(() => {});
  }
};

const main = async () => {
  const flags = parseFlags(process.argv.slice(2));
  const { name, code, packageName } = appConfig();
  const tag = process.env.RELEASE_TAG?.trim();
  const track = process.env.RELEASE_TRACK?.trim();
  const problems: string[] = [];
  const report = [
    "### Release preflight",
    "",
    `- Version in \`apps/client/app.json\`: **${name}** (versionCode **${code}**)`,
  ];

  if (!tag) report.push("- Tag: none given, not checked");
  else if (tag === `v${name}`) report.push(`- Tag: \`${tag}\` matches`);
  else
    problems.push(
      `Tag ${tag} does not match version ${name} in apps/client/app.json: ` +
        `the release for this commit is v${name}.`,
    );

  const highest = await highestOnPlay(packageName);
  report.push(`- Highest versionCode on Play: **${highest}**`);
  if (code <= highest)
    problems.push(
      `versionCode ${code} is not higher than ${highest}, already on Play. Run ` +
        "`bundle exec fastlane bump`, commit apps/client/app.json, and release that commit.",
    );
  if (track) report.push(`- Would upload to: \`${track}\`, as a **draft**`);

  let notes: Note[] = [];
  try {
    const fromBody = notesFromBody(process.env.RELEASE_BODY ?? "");
    if (fromBody) {
      notes = fromBody;
      report.push("- Notes: from the `## en` / `## ar` sections of the release body");
      if (flags.has("write"))
        for (const n of fromBody) {
          const dir = resolve(metadataRoot, n.language, "changelogs");
          mkdirSync(dir, { recursive: true });
          writeFileSync(resolve(dir, `${code}.txt`), `${n.text}\n`);
        }
    } else {
      const fromRepo = notesFor(String(code));
      notes = fromRepo;
      for (const language of Object.values(noteLocales)) {
        const found = fromRepo.find((n) => n.language === language);
        if (!found) problems.push(`No release notes for ${language} (see docs/release.md).`);
        else report.push(`- Notes (${language}): \`${found.source}\``);
        if (found?.source.endsWith("default.txt"))
          console.log(
            `::warning::${language} uses default.txt. Is it still right for ${name} (${code})?`,
          );
      }
    }
  } catch (error) {
    problems.push(error instanceof Error ? error.message : String(error));
  }

  for (const n of notes) report.push("", `**${n.language}**`, "", "```text", n.text, "```");
  report.push("", ...(problems.length ? problems.map((p) => `❌ ${p}`) : ["✅ Ready."]), "");

  console.log(report.join("\n"));
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary) appendFileSync(summary, `${report.join("\n")}\n`);
  if (problems.length) throw new Error(problems.join("\n"));
};

await run(main);
