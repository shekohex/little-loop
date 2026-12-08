/**
 * An optional proxy for what the importer fetches, `http://user:password@host:port`:
 * set in the dashboard, or else the one line of the file named by
 * `IMPORT_PROXY_FILE`. Neither the address nor anything about it is logged.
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
import { ImportError, importError } from "./errors.ts";

/** Stops rather than go out directly when told not to, and quotes nothing. */
const parse = (value: string) => {
  const url = URL.parse(value.trim());
  if (!url || (url.protocol !== "http:" && url.protocol !== "https:")) {
    throw importError("network", "the proxy setting is not an http or https address");
  }
  return url;
};

const load = (path: string | undefined) => {
  if (!path) return null;
  const url = parse(readFileSync(path, "utf8"));
  log("outbound proxy from the deploy in use");
  return url;
};

export const deployProxy = load(process.env.IMPORT_PROXY_FILE);

export let proxy = deployProxy;

/** The dashboard's proxy, or `null` to go back to the deploy's. */
export const useProxy = (address: string | null) => {
  const next = address === null ? deployProxy : parse(address);
  if (next?.href !== proxy?.href) log("outbound proxy changed", { inUse: next !== null });
  proxy = next;
};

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
    // Node's messages name the proxy's host and port, which are part of the secret.
    sent.on("error", (error) =>
      fail(
        error instanceof ImportError
          ? error
          : importError("network", "the proxy could not be reached"),
      ),
    );
    sent.end();
  });
