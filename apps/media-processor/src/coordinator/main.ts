/**
 * The media processor's coordinator: the part with the credential and the
 * network. It asks the server for work, so nothing connects to it; fetches what
 * a job needs; and hands every file that has to be opened to the decoder, which
 * has neither a network nor a credential.
 */
import { mkdir, mkdtemp, readFile, rm, statfs } from "node:fs/promises";
import { join } from "node:path";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";
import type { ImportError } from "../importer/errors.ts";
import { deployProxy } from "../importer/proxy.ts";
import { deployCookies, hasTokenServer, makeSources } from "../importer/sources.ts";
import { log, scrub } from "../log.ts";
import { handoffSocket, type Job, type JobKind } from "../protocol.ts";
import { type Handoff, makeHandoff } from "./handoff.ts";
import { download, probe, type Tools } from "./imports.ts";
import { scriptRunner } from "./script.ts";
import { claim, getSource, Lost, post, putOutput, report, serverUrl } from "./server.ts";

const workRoot = "/work/jobs";

const contentTypes: Record<string, string> = {
  "video.mp4": "video/mp4",
  "thumbnail.jpg": "image/jpeg",
};

/** An uploaded or downloaded file, turned into what devices can show. */
const prepare = async (job: Job, directory: string, handoff: Handoff, signal: AbortSignal) => {
  const source = join(directory, "source");
  await getSource(job, source, signal);
  const result = await handoff.run(
    job.kind === "thumbnail" ? "image" : "video",
    { source },
    directory,
    job.limits,
    signal,
  );
  if (signal.aborted) return;
  if (!result.ok) {
    log("job failed", { video: job.videoId, failure: result.failure, detail: result.detail });
    await post(job, "fail", {
      failure: result.failure,
      detail: result.detail,
      // A crash may be chance; a bad file stays bad.
      retry: result.failure === "internal",
    });
    return;
  }
  for (const name of result.outputs) {
    const type = contentTypes[name];
    if (type) await putOutput(job, name, join(directory, name), type);
  }
  await post(job, "complete", { video: result.video ?? null });
  log("job done", { kind: job.kind, video: job.videoId, note: result.note });
};

/**
 * A sprite pack: the decoder opens the zip. What it re-encoded is sent on, with
 * its verdict, for the server to check.
 */
const unpack = async (job: Job, directory: string, handoff: Handoff, signal: AbortSignal) => {
  const source = join(directory, "source");
  await getSource(job, source, signal);
  const result = await handoff.run("pack", { source }, directory, job.limits, signal);
  if (signal.aborted) return;
  if (!result.ok) {
    log("job failed", { pack: job.videoId, failure: result.failure, detail: result.detail });
    await post(job, "fail", {
      failure: result.failure,
      detail: result.detail,
      retry: result.failure === "internal",
    });
    return;
  }
  const verdict: unknown = JSON.parse(await readFile(join(directory, "answer.json"), "utf8"));
  for (const name of result.outputs) {
    if (name.startsWith("atlas-")) {
      await putOutput(job, name, join(directory, name), "image/webp");
    }
  }
  await post(job, "complete", { sprites: verdict });
  const { ok, reason } = (verdict ?? {}) as { ok?: boolean; reason?: string };
  log("job done", { kind: job.kind, upload: job.videoId, ok, reason: reason && scrub(reason) });
};

const handle = async (job: Job, tools: Tools) => {
  const about = { kind: job.kind, household: job.householdId, video: job.videoId };
  log("job claimed", { ...about, bytes: job.sourceBytes, source: job.link?.source });
  const directory = await mkdtemp(join(workRoot, "job-"));
  const abort = new AbortController();
  let progress: number | undefined;
  const beat = () =>
    post(job, "heartbeat", { progress }).catch((error: Error) => {
      if (error instanceof Lost) abort.abort();
      else log("heartbeat failed", { error: scrub(error.message) });
    });
  // Often while downloading, so the parent sees it move.
  const heartbeat = setInterval(beat, job.kind === "download" ? 2000 : 15_000);

  try {
    if (job.kind === "sprites") {
      await unpack(job, directory, tools.handoff, abort.signal);
      return;
    }
    if (job.kind === "ingest" || job.kind === "thumbnail") {
      await prepare(job, directory, tools.handoff, abort.signal);
      return;
    }
    const work =
      job.kind === "probe"
        ? probe(job, directory, tools)
        : download(job, directory, tools, (fraction) => {
            progress = Math.floor(fraction * 100) / 100;
          });
    await Effect.runPromise(
      work.pipe(
        Effect.catchTag("ImportError", (error: ImportError) =>
          Effect.promise(async () => {
            log("import failed", {
              ...about,
              failure: error.failure,
              detail: error.detail,
              retry: error.retry,
            });
            await post(job, "fail", {
              failure: error.failure,
              detail: error.detail,
              retry: error.retry,
            });
          }),
        ),
      ),
      { signal: abort.signal },
    );
    log("job ended", about);
  } catch (error) {
    if (abort.signal.aborted || error instanceof Lost) {
      log("job abandoned", about);
      return;
    }
    const detail = scrub(error instanceof Error ? error.message : String(error));
    log("job interrupted", { ...about, detail });
    await post(job, "fail", { failure: "storage", detail, retry: true }).catch(() => {});
  } finally {
    clearInterval(heartbeat);
    await rm(directory, { recursive: true, force: true });
  }
};

/** One job at a time in each lane. */
const lane = (kind: JobKind, tools: Tools) =>
  Effect.tryPromise(async () => {
    const job = await claim(kind);
    if (job) await handle(job, tools);
    return job !== null;
  }).pipe(
    // Busy: take the next one at once. Idle: wait a moment.
    Effect.flatMap((busy) => (busy ? Effect.void : Effect.sleep("1 second"))),
    Effect.tapError((error) =>
      Effect.sync(() => log("server not answering", { error: scrub(String(error.cause)) })),
    ),
    Effect.retry(Schedule.spaced("5 seconds")),
    Effect.forever,
  );

/** Every few seconds, so the dashboard can tell whether this is alive. */
const sayHowItIs = (handoff: Handoff) =>
  Effect.tryPromise(async () => {
    const disk = await statfs(workRoot);
    await report({
      disk: { freeBytes: disk.bavail * disk.bsize, totalBytes: disk.blocks * disk.bsize },
      decoder: handoff.connected(),
      tokenServer: hasTokenServer,
      deployCookies: Object.keys(deployCookies),
      deployProxy: deployProxy !== null,
    });
  }).pipe(
    // The lanes already say when the server is not answering.
    Effect.ignore,
    Effect.andThen(Effect.sleep("15 seconds")),
    Effect.forever,
  );

// Whatever a previous run left behind, half downloads included.
await rm(workRoot, { recursive: true, force: true });
await mkdir(workRoot, { recursive: true });
const handoff = await makeHandoff(handoffSocket);
const tools: Tools = { handoff, sources: makeSources(scriptRunner(handoff, workRoot)) };
log("coordinator started", { server: serverUrl, uid: process.getuid?.() });

process.on("SIGTERM", () => process.exit(0));
Effect.runFork(
  Effect.all(
    [
      sayHowItIs(handoff),
      lane("ingest", tools),
      lane("thumbnail", tools),
      lane("sprites", tools),
      // Two of each, shared fairly: the server gives a household one at a time.
      lane("probe", tools),
      lane("probe", tools),
      lane("download", tools),
      lane("download", tools),
    ],
    { concurrency: "unbounded" },
  ),
);
