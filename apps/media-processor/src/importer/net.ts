/**
 * The only way the importer reaches the internet. For every request, and again
 * for every redirect:
 *
 * - HTTPS on the usual port, to a host the source named, never to an address;
 * - every address the name resolves to must be a public one, and the connection
 *   is made to one of those checked addresses, so the name cannot answer
 *   differently a moment later;
 * - answers are bounded in size and in time;
 * - a cookie is never carried on to another host by a redirect.
 *
 * With an outbound proxy (`proxy.ts`) the checks are the same, and the proxy is
 * told which checked address to connect to.
 */
import { type LookupAddress, lookup as resolve } from "node:dns";
import { createWriteStream } from "node:fs";
import type { IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { PassThrough, type Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { connect as tlsConnect } from "node:tls";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";
import * as Effect from "effect/Effect";
import { redact, scrub } from "../log.ts";
import type { Jar } from "./cookies.ts";
import { ImportError, importError } from "./errors.ts";
import { proxy, tunnel } from "./proxy.ts";

/** Everything that is this machine, this network or reserved. */
const reserved4 = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16], // link-local, where cloud metadata lives
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  reserved4.addSubnet(network, prefix, "ipv4");
}

// IPv6 is the other way round: only global unicast, less its special parts.
const global6 = new BlockList();
global6.addSubnet("2000::", 3, "ipv6");
const reserved6 = new BlockList();
for (const [network, prefix] of [
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["3fff::", 20],
] as const) {
  reserved6.addSubnet(network, prefix, "ipv6");
}

export const isPublicAddress = (address: string) => {
  const family = isIP(address);
  if (family === 4) return !reserved4.check(address, "ipv4");
  if (family === 6) return global6.check(address, "ipv6") && !reserved6.check(address, "ipv6");
  return false;
};

const refuse = (detail: string) => importError("unsafe-link", detail);

/** `name.example` exactly, or `*.example` for what is under it. */
const named = (host: string, rules: ReadonlyArray<string>) =>
  rules.some((rule) => (rule.startsWith("*.") ? host.endsWith(rule.slice(1)) : host === rule));

const check = (url: URL, hosts: ReadonlyArray<string>) => {
  const where = redact(url.href);
  if (url.protocol !== "https:") throw refuse(`not https: ${where}`);
  if (url.username || url.password || url.port) throw refuse(`odd address: ${where}`);
  const host = url.hostname.replace(/\.$/, "");
  if (isIP(host.replace(/^\[|\]$/g, ""))) throw refuse(`an IP address: ${where}`);
  if (!named(host, hosts)) throw refuse(`host not allowed: ${url.host}`);
};

/** Resolves like Node does, and answers only if every address is public. */
const guardedLookup: LookupFunction = (hostname, options, callback) => {
  resolve(hostname, { all: true, verbatim: true }, (error, addresses: LookupAddress[]) => {
    const blocked = error ?? addresses.find(({ address }) => !isPublicAddress(address));
    const [first] = addresses ?? [];
    if (blocked || !first) {
      const failure =
        error || !blocked
          ? importError("network", `cannot resolve ${hostname}`)
          : refuse(`${hostname} resolves to ${(blocked as LookupAddress).address}`);
      return callback(failure as unknown as NodeJS.ErrnoException, "", 4);
    }
    if (options.all) return callback(null, addresses);
    callback(null, first.address, first.family);
  });
};

export interface Request {
  readonly method?: "GET" | "POST";
  readonly headers?: Record<string, string>;
  readonly body?: string | Uint8Array;
  /** The operator's cookies: sent, and updated by every answer from this host. */
  readonly jar?: Jar | null;
}

export interface Opened {
  readonly response: IncomingMessage;
  /** Where the redirects ended. */
  readonly url: URL;
}

const maxRedirects = 5;
/** Without a byte for this long, a connection is given up. */
const idleMs = 30_000;

/** An address of `hostname`, if every one it has is public. */
const checkedAddress = (hostname: string) =>
  new Promise<string>((done, fail) => {
    guardedLookup(hostname, { all: true }, (error, found) => {
      if (error) return fail(error);
      const addresses = found as LookupAddress[];
      // Proxies reach IPv4 more reliably.
      const [first] = [...addresses].sort((a, b) => a.family - b.family);
      done(first?.address ?? "");
    });
  });

/** How the connection is made: to a checked address, directly or by proxy. */
const connection = async (url: URL, through: URL | null, signal: AbortSignal) => {
  // A new connection each time, so the check covers every one.
  if (!through) return { agent: false as const, lookup: guardedLookup };
  const socket = await tunnel(through, await checkedAddress(url.hostname), signal, idleMs);
  return { createConnection: () => tlsConnect({ socket, servername: url.hostname }) };
};

const once = async (url: URL, request: Request, signal: AbortSignal) => {
  // Read once: the setting can change while this request is under way.
  const through = proxy;
  const how = await connection(url, through, signal);
  return new Promise<IncomingMessage>((done, fail) => {
    const sent = httpsRequest(
      url,
      {
        method: request.method ?? "GET",
        headers: {
          ...request.headers,
          ...(request.jar ? { cookie: request.jar.header() } : {}),
          ...(request.body ? { "content-length": String(Buffer.byteLength(request.body)) } : {}),
        },
        ...how,
        signal,
        timeout: idleMs,
      },
      (response) => {
        // Through a proxy this is the proxy's address, and the target's was
        // checked before asking for it.
        const address = response.socket.remoteAddress ?? "";
        if (!through && !isPublicAddress(address)) {
          response.destroy();
          return fail(refuse(`connected to ${address}`));
        }
        request.jar?.keep(response.headers["set-cookie"]);
        done(response);
      },
    );
    sent.on("timeout", () => sent.destroy(importError("timeout", `${url.host} went quiet`)));
    sent.on("error", fail);
    sent.end(request.body);
  });
};

/** Follows redirects one at a time, checking each place before going there. */
export const open = async (
  target: string,
  hosts: ReadonlyArray<string>,
  request: Request,
  signal: AbortSignal,
): Promise<Opened> => {
  let url = new URL(target);
  let next = request;
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    check(url, hosts);
    const response = await once(url, next, signal);
    const status = response.statusCode ?? 0;
    const location = response.headers.location;
    if (status < 300 || status >= 400 || !location) return { response, url };
    response.destroy();
    const from = url.host;
    url = new URL(location, url);
    if (url.host !== from) {
      const kept = Object.entries(next.headers ?? {}).filter(
        ([name]) => !/^(cookie|authorization)$/i.test(name),
      );
      next = { ...next, headers: Object.fromEntries(kept), jar: null };
    }
    if (status === 303 || ((status === 301 || status === 302) && next.method === "POST")) {
      const { body: _, method: __, ...rest } = next;
      next = rest;
    }
  }
  throw importError("provider", `too many redirects at ${url.host}`);
};

/** Anything that went wrong on the way, as one of the categories. */
export const asImportError = (error: unknown) => {
  if (error instanceof ImportError) return error;
  const cause = error as NodeJS.ErrnoException & { cause?: unknown };
  if (cause.cause instanceof ImportError) return cause.cause;
  const code = cause.code ?? cause.name;
  return importError(
    code === "ABORT_ERR" || code === "AbortError" ? "timeout" : "network",
    scrub(`${code}: ${cause.message}`),
  );
};

const limited = (maxBytes: number, onBytes?: (total: number) => void) => {
  let total = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      total += chunk.length;
      if (total > maxBytes) return done(importError("too-large", `more than ${maxBytes} bytes`));
      onBytes?.(total);
      done(null, chunk);
    },
  });
};

const decoded = (response: IncomingMessage): Readable => {
  const encoding = response.headers["content-encoding"];
  const decoder =
    encoding === "gzip"
      ? createGunzip()
      : encoding === "br"
        ? createBrotliDecompress()
        : encoding === "deflate"
          ? createInflate()
          : new PassThrough();
  response.on("error", (error) => decoder.destroy(error));
  return response.pipe(decoder);
};

/** Pages and API answers are text of a sensible size. */
const maxPageBytes = 12 * 1024 * 1024;

export interface Page {
  readonly status: number;
  readonly url: URL;
  readonly headers: IncomingMessage["headers"];
  readonly text: string;
}

const read = async (response: IncomingMessage) => {
  const chunks: Buffer[] = [];
  await pipeline(decoded(response), limited(maxPageBytes), async (source) => {
    for await (const chunk of source) chunks.push(chunk as Buffer);
  });
  return Buffer.concat(chunks);
};

export interface Http {
  readonly page: (url: string, request?: Request) => Effect.Effect<Page, ImportError>;
  /** Headers only: where it leads and what is there, without reading it. */
  readonly head: (
    url: string,
    request?: Request,
  ) => Effect.Effect<
    { status: number; url: URL; headers: IncomingMessage["headers"] },
    ImportError
  >;
}

/** What one source may reach. */
export const httpFor = (hosts: ReadonlyArray<string>): Http => ({
  page: (target, request = {}) =>
    Effect.tryPromise({
      try: async (signal) => {
        const { response, url } = await open(
          target,
          hosts,
          { ...request, headers: { "accept-encoding": "gzip, br", ...request.headers } },
          signal,
        );
        return {
          status: response.statusCode ?? 0,
          url,
          headers: response.headers,
          text: (await read(response)).toString("utf8"),
        };
      },
      catch: asImportError,
    }),
  head: (target, request = {}) =>
    Effect.tryPromise({
      try: async (signal) => {
        const { response, url } = await open(target, hosts, request, signal);
        response.destroy();
        return { status: response.statusCode ?? 0, url, headers: response.headers };
      },
      catch: asImportError,
    }),
});

/**
 * `fetch` for a library that wants one, with the same guard on every request it
 * makes. Where it sends cookies, the jar's newest go instead.
 */
export const guardedFetch =
  (hosts: ReadonlyArray<string>, jar: Jar | null) =>
  async (input: string | URL | globalThis.Request, init?: RequestInit): Promise<Response> => {
    const request = new globalThis.Request(input, init);
    const headers: Record<string, string> = {
      ...Object.fromEntries(request.headers),
      "accept-encoding": "gzip, br",
    };
    const signedIn = jar !== null && headers.cookie !== undefined;
    const body = request.body ? new Uint8Array(await request.arrayBuffer()) : undefined;
    const { response } = await open(
      request.url,
      hosts,
      {
        method: request.method === "POST" ? "POST" : "GET",
        headers,
        ...(body ? { body } : {}),
        ...(signedIn ? { jar } : {}),
      },
      AbortSignal.timeout(idleMs),
    );
    const status = response.statusCode ?? 502;
    const type = response.headers["content-type"];
    return new Response(status === 204 || status === 304 ? null : await read(response), {
      status,
      headers: type ? { "content-type": type } : {},
    });
  };

/**
 * Whether the whole of a file is on offer: asks for its last two bytes. Some
 * addresses give the beginning to anyone and refuse the rest.
 */
export const reachesEnd = (
  media: Download,
  hosts: ReadonlyArray<string>,
  size: number,
): Effect.Effect<boolean, ImportError> =>
  Effect.tryPromise({
    try: async (signal) => {
      const range = `bytes=${Math.max(0, size - 2)}-${size - 1}`;
      const { response } = await open(
        media.url,
        hosts,
        { headers: { ...media.headers, range } },
        signal,
      );
      response.destroy();
      return response.statusCode === 206;
    },
    catch: asImportError,
  });

export interface Download {
  readonly url: string;
  readonly headers: Record<string, string>;
  /** Ask in pieces of this size, for sites that slow down long requests. */
  readonly chunkBytes?: number;
}

const statusError = (status: number, host: string) =>
  importError(
    status === 404 || status === 410 ? "unavailable" : "provider",
    `${host} answered ${status}`,
    status === 429 || status >= 500,
  );

/** Streams a file to disk, never past `maxBytes`. */
export const fetchFile = async (
  media: Download,
  hosts: ReadonlyArray<string>,
  path: string,
  maxBytes: number,
  signal: AbortSignal,
  onProgress: (fraction: number) => void,
  /** Add to what is there, for a file that comes in separate parts. */
  append = false,
): Promise<number> => {
  let written = 0;
  let total: number | null = null;
  const tooLarge = (size: number) => importError("too-large", `${size} bytes, over ${maxBytes}`);

  do {
    const range: Record<string, string> = media.chunkBytes
      ? { range: `bytes=${written}-${written + media.chunkBytes - 1}` }
      : {};
    const { response, url } = await open(
      media.url,
      hosts,
      { headers: { ...media.headers, ...range } },
      signal,
    );
    const status = response.statusCode ?? 0;
    if (status !== 200 && status !== 206) {
      response.destroy();
      throw statusError(status, url.host);
    }
    const length = Number(response.headers["content-length"] ?? Number.NaN);
    const whole = /\/(\d+)$/.exec(response.headers["content-range"] ?? "")?.[1];
    total = status === 206 && whole ? Number(whole) : Number.isFinite(length) ? length : null;
    // Refused before a byte of it is read, when the size is announced.
    if (total !== null && total > maxBytes) {
      response.destroy();
      throw tooLarge(total);
    }
    const before = written;
    await pipeline(
      response,
      limited(maxBytes - before, (bytes) => {
        written = before + bytes;
        if (total) onProgress(Math.min(1, written / total));
      }),
      createWriteStream(path, { flags: before === 0 && !append ? "w" : "a" }),
      { signal },
    );
    if (status === 200) break;
    if (written === before) throw importError("network", `${url.host} sent nothing`);
  } while (total !== null && written < total);

  if (total !== null && written < total) {
    throw importError("network", `stopped at ${written} of ${total} bytes`);
  }
  if (written === 0) throw importError("provider", "the file was empty");
  return written;
};
