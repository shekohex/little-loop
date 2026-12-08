/**
 * An optional proxy for what the importer fetches, from the file named by
 * `IMPORT_PROXY_FILE`: one line, `http://user:password@host:port`.
 *
 * The proxy is never given a name to look up. `net.ts` resolves and checks the
 * target itself and asks for a tunnel to that very address, and TLS still checks
 * the certificate against the name, end to end.
 */
import { readFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import type { Socket } from "node:net";
import { log } from "../log.ts";
import { importError } from "./errors.ts";

const load = (path: string | undefined) => {
  if (!path) return null;
  let url: URL;
  try {
    url = new URL(readFileSync(path, "utf8").trim());
  } catch {
    // Stop, rather than go out directly when told not to. No quoting the file.
    throw new Error("IMPORT_PROXY_FILE does not hold a proxy address");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("the proxy must be an http or https one");
  }
  log("outbound proxy in use");
  return url;
};

export const proxy = load(process.env.IMPORT_PROXY_FILE);

const authorization = (url: URL): Record<string, string> => {
  if (!url.username) return {};
  const pair = `${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}`;
  return { "proxy-authorization": `Basic ${Buffer.from(pair).toString("base64")}` };
};

/** A raw connection to `address:443`, made by the proxy. */
export const tunnel = (through: URL, address: string, signal: AbortSignal, timeout: number) =>
  new Promise<Socket>((done, fail) => {
    const target = address.includes(":") ? `[${address}]:443` : `${address}:443`;
    const send = through.protocol === "https:" ? httpsRequest : httpRequest;
    const sent = send({
      host: through.hostname.replace(/^\[|\]$/g, ""),
      port: through.port || (through.protocol === "https:" ? 443 : 80),
      method: "CONNECT",
      path: target,
      headers: { host: target, ...authorization(through) },
      signal,
      timeout,
    });
    sent.on("connect", (response, socket) => {
      if (response.statusCode === 200) return done(socket);
      socket.destroy();
      fail(importError("network", `the proxy answered ${response.statusCode}`));
    });
    sent.on("timeout", () => sent.destroy(importError("timeout", "the proxy went quiet")));
    sent.on("error", fail);
    sent.end();
  });
