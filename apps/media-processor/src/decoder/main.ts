/**
 * The decoder: the only part that opens files from strangers. Its container has
 * no network, no credential, a read-only system and limits on memory, processor
 * time and processes. Its one door is the coordinator's Unix socket, where it
 * asks for a task and gets a token good for that task alone.
 */
import { spawn } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { Agent, request as httpRequest, type IncomingMessage } from "node:http";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { log, scrub } from "../log.ts";
import {
  handoffSocket,
  type Lane,
  lanes,
  type Task,
  type TaskResult,
  taskSeconds,
} from "../protocol.ts";

const scratch = "/scratch/tasks";
const memoryLimit = 1536 * 1024 ** 2;
const diskLimit = 3 * 1024 ** 3;

const call = (
  method: "GET" | "PUT" | "POST",
  path: string,
  token?: string,
  body?: { readonly path: string; readonly size: number } | string,
  agent?: Agent,
) =>
  new Promise<IncomingMessage>((resolve, reject) => {
    const sent = httpRequest(
      {
        socketPath: handoffSocket,
        path,
        method,
        ...(agent ? { agent } : {}),
        headers: {
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...(body === undefined
            ? {}
            : {
                "content-length": String(
                  typeof body === "string" ? Buffer.byteLength(body) : body.size,
                ),
              }),
        },
      },
      resolve,
    );
    sent.on("error", reject);
    if (typeof body === "object") {
      pipeline(createReadStream(body.path), sent).catch(reject);
    } else {
      sent.end(body);
    }
  });

const succeed = (response: IncomingMessage) => {
  response.resume();
  if ((response.statusCode ?? 0) >= 300) throw new Error(`answered ${response.statusCode}`);
};

/**
 * One lasting connection per kind of task. The coordinator answers no other for
 * that kind while it is open, and a task process is not given it.
 */
const asking = Object.fromEntries(
  lanes.map((lane) => [lane, new Agent({ keepAlive: true, maxSockets: 1 })]),
) as Record<Lane, Agent>;

const nextTask = async (lane: Lane) => {
  const response = await call("GET", `/lanes/${lane}`, undefined, undefined, asking[lane]);
  if (response.statusCode !== 200) {
    response.resume();
    if (response.statusCode !== 204) throw new Error(`asking answered ${response.statusCode}`);
    return null;
  }
  let body = "";
  for await (const chunk of response) body += chunk;
  return JSON.parse(body) as Task;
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

/** What to run for a task. A site's script also gets no file access of its own. */
const command = (task: Task, directory: string) => {
  const here = import.meta.dirname;
  if (task.kind !== "script") {
    const limits = JSON.stringify(task.limits);
    return ["--max-old-space-size=512", join(here, "task.ts"), task.kind, directory, limits];
  }
  return [
    "--max-old-space-size=256",
    "--permission",
    `--allow-fs-read=${here}`,
    `--allow-fs-read=${directory}`,
    `--allow-fs-write=${directory}`,
    join(here, "script.ts"),
    directory,
  ];
};

/** Runs the task process, ending it if it takes too long or grows too large. */
const runTask = (task: Task, directory: string) =>
  new Promise<TaskResult>((resolve) => {
    const child = spawn(
      process.execPath,
      command(task, directory),
      // A group of its own, so that nothing it starts outlives it.
      { stdio: ["ignore", "inherit", "inherit"], env: { PATH: process.env.PATH }, detached: true },
    );
    // If memory runs out, this is the process to lose.
    if (child.pid) void writeFile(`/proc/${child.pid}/oom_score_adj`, "900").catch(() => {});

    let stopped: TaskResult | null = null;
    const end = () => {
      try {
        if (child.pid) process.kill(-child.pid, "SIGKILL");
      } catch {}
    };
    const stop = (failure: "timeout" | "too-large", detail: string) => {
      stopped = { ok: false, failure, detail };
      end();
    };
    const deadline = setTimeout(
      () => stop("timeout", "took too long"),
      taskSeconds[task.kind] * 1000,
    );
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
      end();
      resolve(
        stopped ??
          (await readFile(join(directory, "result.json"), "utf8").then(
            (text) => JSON.parse(text) as TaskResult,
            () => ({ ok: false, failure: "internal", detail: `task ended ${code ?? signal}` }),
          )),
      );
    });
  });

const handle = async (task: Task) => {
  const started = Date.now();
  const directory = await mkdtemp(join(scratch, "task-"));
  try {
    for (const name of task.inputs.filter((input) => /^[a-z]+$/.test(input))) {
      const input = await call("GET", `/tasks/${task.id}/inputs/${name}`, task.token);
      if (input.statusCode !== 200) throw new Error(`${name} answered ${input.statusCode}`);
      await pipeline(input, createWriteStream(join(directory, name)));
    }
    const result = await runTask(task, directory);
    for (const name of result.ok ? result.outputs : []) {
      const path = join(directory, name);
      const { size } = await stat(path);
      succeed(await call("PUT", `/tasks/${task.id}/outputs/${name}`, task.token, { path, size }));
    }
    succeed(await call("POST", `/tasks/${task.id}/result`, task.token, JSON.stringify(result)));
    log("task done", {
      kind: task.kind,
      ok: result.ok,
      ...(result.ok ? { note: result.note } : { failure: result.failure }),
      ms: Date.now() - started,
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
};

let busy = 0;

const lane = async (kind: Lane) => {
  for (;;) {
    try {
      const task = await nextTask(kind);
      if (!task) continue;
      busy += 1;
      try {
        await handle(task);
      } finally {
        busy -= 1;
        // With nothing running, anything else alive is something a file started.
        if (busy === 0 && process.env.SWEEP_STRAYS === "1") {
          try {
            process.kill(-1, "SIGKILL");
          } catch {}
        }
      }
    } catch (error) {
      log("coordinator not answering", { error: scrub((error as Error).message) });
      await new Promise((resume) => setTimeout(resume, 2000));
    }
  }
};

await rm(scratch, { recursive: true, force: true });
await mkdir(scratch, { recursive: true });
log("decoder started", { uid: process.getuid?.() });
process.on("SIGTERM", () => process.exit(0));
for (const kind of lanes) void lane(kind);
