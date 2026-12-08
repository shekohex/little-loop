/**
 * HTTPS, held by the app itself: the zone's "Always Use HTTPS" would change
 * other records on it. Cloudflare says how the visitor connected; a request
 * from inside the Docker network says nothing and is left alone.
 */
import { HttpServerResponse } from "effect/http";

/** A year, for this hostname only, and not on the preload list. */
const strictTransport = "max-age=31536000";

const visitorScheme = (headers: Readonly<Record<string, string | undefined>>) => {
  const visitor = headers["cf-visitor"];
  const scheme = visitor && /"scheme"\s*:\s*"(\w+)"/.exec(visitor)?.[1];
  return [scheme, ...(headers["x-forwarded-proto"]?.split(",") ?? [])].map((value) =>
    value?.trim().toLowerCase(),
  );
};

export const makeTransport = (origin: string) => {
  const secure = origin.startsWith("https:");

  return {
    /** Where a request that came over plain HTTP belongs, or `null`. */
    upgrade: (headers: Readonly<Record<string, string | undefined>>, url: URL) =>
      secure && visitorScheme(headers).includes("http")
        ? HttpServerResponse.empty({
            // 308 keeps the method and body.
            status: 308,
            headers: {
              // Always our own host, whatever the request named.
              Location: `${origin}${url.pathname}${url.search}`,
              "Cache-Control": "no-store",
            },
          })
        : null,
    mark: (response: HttpServerResponse.HttpServerResponse) =>
      secure
        ? HttpServerResponse.setHeader(response, "Strict-Transport-Security", strictTransport)
        : response,
  };
};
