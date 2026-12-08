/**
 * The coordinator's side of the hand-over to the decoder: a small HTTP server on
 * a Unix socket, the decoder's only way to the outside. The decoder asks for a
 * task and gets a token that opens that task's file and outputs.
 *
 * A task process runs as the same user as the decoder that started it, and so
 * can reach the socket too. Each kind of task is therefore asked for on one
 * lasting connection, the decoder's, and nobody else is told what is waiting.
 *
 * Whatever comes back is a stranger's word: sizes are bounded, only expected
 * file names are accepted, and the result is checked field by field.
 */
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { chmod, rm, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { Socket } from "node:net";
import { join } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { log, scrub } from "../log.ts";
import {
  type Failure,
  failures,
  type Lane,
  lanes,
  type OutputName,
  outputNames,
  type Task,
  type TaskResult,
  taskSeconds,
} from "../protocol.ts";

interface Pending {
  readonly task: Task;
  /** Where each of the task's inputs is. */
  readonly inputs: Record<string, string>;
  readonly directory: string;
  readonly received: Set<OutputName>;
  readonly settle: (result: TaskResult) => void;
}

/** How long the decoder's question is held open when there is nothing to do. */
const patienceMs = 20_000;

const refused = (failure: Failure, detail: string): TaskResult => ({
  ok: false,
  failure,
  detail,
});

/** The decoder's answer, or `null` if it is not one. */
const readResult = (value: unknown, received: ReadonlySet<OutputName>): TaskResult | null => {
  const result = value as Record<string, unknown> | null;
  if (result?.ok === false) {
    const failure = failures.find((known) => known === result.failure);
    return failure ? refused(failure, scrub(String(result.detail ?? ""))) : null;
  }
  if (result?.ok !== true || !Array.isArray(result.outputs)) return null;
  const outputs = outputNames.filter((name) => (result.outputs as unknown[]).includes(name));
  if (!outputs.every((name) => received.has(name))) return null;
  const video = result.video as Record<string, unknown> | undefined;
  const whole = (n: unknown) => (typeof n === "number" && n > 0 ? Math.round(n) : null);
  const [durationMs, width, height] = [video?.durationMs, video?.width, video?.height].map(whole);
  return {
    ok: true,
    outputs,
    note: scrub(String(result.note ?? "")),
    ...(durationMs && width && height
      ? {
          video: {
            durationMs,
            width,
            height,
            videoCodec: String(video?.videoCodec).slice(0, 16),
            audioCodec:
              typeof video?.audioCodec === "string" ? video.audioCodec.slice(0, 16) : null,
          },
        }
      : {}),
  };
};

const outputLimit = (name: OutputName, maxBytes: number) => {
  if (name === "answer.json") return 64 * 1024;
  if (name === "thumbnail.jpg") return 8 * 1024 ** 2;
  if (name.startsWith("atlas-")) return 20 * 1024 ** 2;
  return maxBytes * 2 + 64 * 1024 ** 2;
};

const sameToken = (given: string, expected: string) =>
  given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));

export const makeHandoff = async (socket: string) => {
  const each = <A>(make: () => A) =>
    Object.fromEntries(lanes.map((lane) => [lane, make()])) as Record<Lane, A>;
  const waiting = each<Pending[]>(() => []);
  const running = each<Pending | null>(() => null);
  const askers = each<Array<(task: Pending | null) => void>>(() => []);
  /** The connection that asks for each kind. */
  const owners = each<Socket | null>(() => null);

  /** Gives the next task of a lane to whoever is asking. */
  const dispatch = (lane: Lane) => {
    if (running[lane]) return;
    const ask = askers[lane][0];
    const next = waiting[lane][0];
    if (!ask || !next) return;
    askers[lane].shift();
    waiting[lane].shift();
    running[lane] = next;
    ask(next);
  };

  const finish = (pending: Pending, result: TaskResult) => {
    const lane = pending.task.kind;
    if (running[lane] === pending) running[lane] = null;
    const at = waiting[lane].indexOf(pending);
    if (at >= 0) waiting[lane].splice(at, 1);
    pending.settle(result);
    dispatch(lane);
  };

  /** Resolves with what the decoder made of `inputs`, files in `directory`. */
  const run = (
    kind: Lane,
    inputs: Record<string, string>,
    directory: string,
    limits: Task["limits"],
    signal: AbortSignal,
  ) =>
    new Promise<TaskResult>((resolve) => {
      let timer: NodeJS.Timeout | undefined;
      const pending: Pending = {
        task: {
          id: randomUUID(),
          token: randomBytes(32).toString("hex"),
          kind,
          inputs: Object.keys(inputs),
          limits,
        },
        inputs,
        directory,
        received: new Set(),
        settle: (result) => {
          clearTimeout(timer);
          resolve(result);
        },
      };
      // The decoder has its own limit; this is for one that stopped answering.
      timer = setTimeout(
        () => finish(pending, refused("timeout", "the decoder did not answer in time")),
        (taskSeconds[kind] + 120) * 1000,
      );
      signal.addEventListener("abort", () => finish(pending, refused("internal", "abandoned")), {
        once: true,
      });
      waiting[kind].push(pending);
      dispatch(kind);
    });

  const ask = (lane: Lane, request: IncomingMessage, response: ServerResponse) => {
    const owner = owners[lane];
    if (owner && owner !== request.socket && !owner.destroyed) {
      log("refused a second asker", { lane });
      return response.writeHead(409).end();
    }
    owners[lane] = request.socket;
    // It asks again only when it is done with what it had, so whatever is still
    // marked as running was lost to a crash or a restart.
    const lost = running[lane];
    if (lost) {
      running[lane] = null;
      lost.settle(refused("internal", "the decoder stopped while working on it"));
    }
    const give = (pending: Pending | null) => {
      clearTimeout(timer);
      if (!pending) return response.writeHead(204).end();
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify(pending.task));
    };
    const leave = () => {
      const at = askers[lane].indexOf(give);
      if (at >= 0) askers[lane].splice(at, 1);
    };
    const timer = setTimeout(() => {
      leave();
      give(null);
    }, patienceMs);
    response.on("close", () => {
      clearTimeout(timer);
      leave();
    });
    askers[lane].push(give);
    dispatch(lane);
  };

  const handle = async (request: IncomingMessage, response: ServerResponse) => {
    const end = (status: number) => response.writeHead(status).end();
    const path = request.url ?? "";
    const lane = lanes.find((known) => path === `/lanes/${known}`);
    if (lane && request.method === "GET") return ask(lane, request, response);

    const [, id, action, name] =
      /^\/tasks\/([\w-]+)\/(inputs|result|outputs)(?:\/([\w.-]+))?$/.exec(path) ?? [];
    const pending = lanes.map((known) => running[known]).find((task) => task?.task.id === id);
    const token = (request.headers.authorization ?? "").replace(/^Bearer /, "");
    if (!pending || !sameToken(token, pending.task.token)) return end(404);

    const input = name && Object.hasOwn(pending.inputs, name) ? pending.inputs[name] : undefined;
    if (action === "inputs" && input && request.method === "GET") {
      const { size } = await stat(input);
      response.writeHead(200, { "content-length": String(size) });
      return pipeline(createReadStream(input), response);
    }
    const output = outputNames.find((known) => known === name);
    if (action === "outputs" && output && request.method === "PUT") {
      const limit = outputLimit(output, pending.task.limits.maxBytes);
      let total = 0;
      const target = join(pending.directory, output);
      await rm(target, { force: true });
      await pipeline(
        request,
        new Transform({
          transform(chunk: Buffer, _encoding, done) {
            total += chunk.length;
            done(total > limit ? new Error("output too large") : null, chunk);
          },
        }),
        createWriteStream(target, { flags: "wx" }),
      );
      pending.received.add(output);
      return end(204);
    }
    if (action === "result" && request.method === "POST") {
      let body = "";
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 16 * 1024) return end(413);
      }
      const result = readResult(JSON.parse(body), pending.received);
      finish(pending, result ?? refused("internal", "the decoder's answer made no sense"));
      return end(204);
    }
    return end(404);
  };

  const server = createServer((request, response) => {
    handle(request, response).catch((error: Error) => {
      log("hand-over failed", { error: scrub(error.message) });
      response.destroy();
    });
  });
  // A large video takes a while to cross.
  server.requestTimeout = 0;
  // The decoder's lasting connections are never closed for being quiet.
  server.keepAliveTimeout = 0;
  await rm(socket, { force: true });
  await new Promise<void>((done) => server.listen(socket, done));
  // The directory is the decoder's group's to enter, not to change.
  await chmod(socket, 0o660);

  /** The decoder holds a connection for every kind of work. */
  const connected = () => lanes.every((lane) => owners[lane] && !owners[lane].destroyed);

  return { run, connected };
};

export type Handoff = Awaited<ReturnType<typeof makeHandoff>>;
