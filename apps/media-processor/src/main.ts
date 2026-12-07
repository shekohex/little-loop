/**
 * The media processor. It asks the server for work, so nothing connects to it,
 * and it holds nothing the server could not hand out again.
 *
 * M5's link importer will be one more job kind: it only differs in where the
 * source file comes from.
 */

import { spawn } from "node:child_process";
import { createWriteStream, openAsBlob } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, statfs } from "node:fs/promises";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import * as Effect from "effect/Effect";
import * as Schedule from "effect/Schedule";
import type { Job, JobKind, TaskResult } from "./protocol.ts";

const server = process.env.SERVER_URL;
const token = process.env.PROCESSOR_TOKEN;
if (!server || !token) throw new Error("SERVER_URL and PROCESSOR_TOKEN are required");

const workRoot = "/tmp/littleloop";
/** Wall-clock limit for one task. */
const timeLimit: Record<JobKind, number> = { ingest: 30 * 60_000, thumbnail: 60_000 };
const memoryLimit = 2 * 1024 ** 3;
const diskLimit = 3 * 1024 ** 3;

const log = (message: string, fields: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ at: new Date().toISOString(), message, ...fields }));

const request = async (path: string, init: RequestInit = {}) => {
  const response = await fetch(`${server}/api/internal/${path}`, {
    ...init,
    headers: { ...init.headers, authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`${path.split("/").pop()} answered ${response.status}`);
  return response;
};

const jobPath = (job: Job, action: string) =>
  `jobs/${job.kind}/${job.householdId}/${job.videoId}/${action}?lease=${job.lease}`;

const post = (job: Job, action: string, body?: unknown) =>
  request(jobPath(job, action), {
    method: "POST",
    ...(body === undefined
      ? {}
      : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });

const claim = async (kind: JobKind) => {
  const response = await request(`jobs/claim?kind=${kind}`, { method: "POST" });
  return response.status === 204 ? null : ((await response.json()) as Job);
};

const download = async (job: Job, target: string) => {
  const { bavail, bsize } = await statfs(workRoot);
  // The source, the converted copy and some room to spare.
  if (bavail * bsize < job.sourceBytes * 3 + 256 * 1024 ** 2) throw new Error("not enough disk");
  const response = await request(jobPath(job, "source"));
  if (!response.body) throw new Error("empty source");
  let received = 0;
  const bounded = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      received += chunk.length;
      done(received > job.limits.maxBytes ? new Error("source is too large") : null, chunk);
    },
  });
  await pipeline(
    Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]),
    bounded,
    createWriteStream(target),
  );
};

const directorySize = async (directory: string) => {
  const names = await readdir(directory);
  const sizes = await Promise.all(
    names.map((name) =>
      stat(join(directory, name)).then(
        (file) => file.size,
        () => 0,
      ),
    ),
  );
  return sizes.reduce((total, size) => total + size, 0);
};

const residentBytes = (pid: number) =>
  readFile(`/proc/${pid}/status`, "utf8").then(
    (status) => Number(/VmRSS:\s+(\d+)/.exec(status)?.[1] ?? 0) * 1024,
    () => 0,
  );

/** Runs the task process, ending it if it takes too long or grows too large. */
const runTask = (job: Job, directory: string) =>
  new Promise<TaskResult>((resolve) => {
    const child = spawn(
      process.execPath,
      [
        "--max-old-space-size=512",
        join(import.meta.dirname, "task.ts"),
        job.kind,
        directory,
        JSON.stringify(job.limits),
      ],
      // The task needs neither the token nor the server.
      { stdio: ["ignore", "inherit", "inherit"], env: { PATH: process.env.PATH } },
    );
    let stopped: TaskResult | null = null;
    const stop = (failure: "timeout" | "too-large", detail: string) => {
      stopped = { ok: false, failure, detail };
      child.kill("SIGKILL");
    };
    const deadline = setTimeout(() => stop("timeout", "took too long"), timeLimit[job.kind]);
    const watch = setInterval(async () => {
      if (child.pid && (await residentBytes(child.pid)) > memoryLimit) {
        stop("too-large", "needed too much memory");
      }
      if ((await directorySize(directory).catch(() => 0)) > diskLimit) {
        stop("too-large", "needed too much disk");
      }
    }, 1000);
    child.on("exit", async (code, signal) => {
      clearTimeout(deadline);
      clearInterval(watch);
      resolve(
        stopped ??
          (await readFile(join(directory, "result.json"), "utf8").then(
            (text) => JSON.parse(text) as TaskResult,
            () => ({ ok: false, failure: "internal", detail: `task ended ${code ?? signal}` }),
          )),
      );
    });
  });

const contentTypes = { "video.mp4": "video/mp4", "thumbnail.jpg": "image/jpeg" } as const;

const handle = async (job: Job) => {
  const started = Date.now();
  const about = { kind: job.kind, household: job.householdId, video: job.videoId };
  log("job claimed", { ...about, bytes: job.sourceBytes });
  const directory = await mkdtemp(join(workRoot, "job-"));
  const heartbeat = setInterval(() => {
    post(job, "heartbeat").catch((error: Error) =>
      log("heartbeat failed", { error: error.message }),
    );
  }, 15_000);
  try {
    await download(job, join(directory, "source"));
    const result = await runTask(job, directory);
    if (!result.ok) {
      log("job failed", { ...about, failure: result.failure, detail: result.detail });
      await post(job, "fail", {
        failure: result.failure,
        detail: result.detail,
        // A crash may be chance; a bad file stays bad.
        retry: result.failure === "internal",
      });
      return;
    }
    let storedBytes = 0;
    for (const name of result.outputs) {
      const body = await openAsBlob(join(directory, name), { type: contentTypes[name] });
      storedBytes += body.size;
      await request(jobPath(job, `outputs/${name}`), { method: "PUT", body });
    }
    await post(job, "complete", { video: result.video ?? null, storedBytes });
    log("job done", { ...about, note: result.note, ms: Date.now() - started });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    log("job interrupted", { ...about, detail });
    await post(job, "fail", { failure: "storage", detail, retry: true });
  } finally {
    clearInterval(heartbeat);
    await rm(directory, { recursive: true, force: true });
  }
};

/** One job of a kind at a time, so a long video never holds up a picture. */
const lane = (kind: JobKind) =>
  Effect.tryPromise(async () => {
    const job = await claim(kind);
    if (job) await handle(job);
    return job !== null;
  }).pipe(
    // Busy: take the next one at once. Idle: wait a moment.
    Effect.flatMap((busy) => (busy ? Effect.void : Effect.sleep("1 second"))),
    Effect.tapError((error) =>
      Effect.sync(() => log("server not answering", { error: String(error.cause) })),
    ),
    Effect.retry(Schedule.spaced("5 seconds")),
    Effect.forever,
  );

// Whatever a previous run left behind.
await rm(workRoot, { recursive: true, force: true });
await mkdir(workRoot, { recursive: true });
log("media processor started", { server });

process.on("SIGTERM", () => process.exit(0));
Effect.runFork(Effect.all([lane("ingest"), lane("thumbnail")], { concurrency: "unbounded" }));
