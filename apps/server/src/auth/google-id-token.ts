/**
 * Android's own Google sign-in. The app asks here for a nonce, Credential
 * Manager gets an ID token carrying it, and `/sign-in/social` trades that token
 * for a session in the same response, with no browser and no redirect.
 *
 * A token is taken only if Google signed it for this server's client or for an
 * app client it accepts, it has not expired, and its nonce comes from a challenge
 * handed out here that has not been used. For an app client the nonce also has to
 * name this server's address (docs/decisions.md, "The app's own Google client").
 */
import { boundNoncePrefix, boundNonceText } from "@littleloop/shared/google";
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint, createAuthMiddleware } from "better-auth/api";
import * as Effect from "effect/Effect";
import { SqlClient } from "effect/sql";
import { createRemoteJWKSet, decodeJwt, type JWTVerifyGetKey, jwtVerify } from "jose";

const nonceSeconds = 5 * 60;

export const googleKeys: JWTVerifyGetKey = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);

export const keepNonce = Effect.fn("nonce.keep")(function* (hash: string, expiresAt: number) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`DELETE FROM google_nonce WHERE expires_at < ${Date.now()}`;
  yield* sql`INSERT INTO google_nonce (nonce_hash, expires_at) VALUES (${hash}, ${expiresAt})`;
});

/** Whether this nonce was waiting to be used. Asking uses it up. */
export const takeNonce = Effect.fn("nonce.take")(function* (hash: string) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<{ expires_at: number }>`
    DELETE FROM google_nonce WHERE nonce_hash = ${hash} RETURNING expires_at`;
  return row !== undefined && row.expires_at > Date.now();
});

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

const sha256 = async (value: string) =>
  hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));

export interface IdTokenSettings {
  readonly clientId: string;
  /** App clients taken besides `clientId`; empty when there are none. */
  readonly appAudiences: ReadonlyArray<string>;
  readonly publicOrigin: string;
  readonly keys: JWTVerifyGetKey;
  readonly keep: (nonceHash: string, expiresAt: number) => Promise<unknown>;
  readonly take: (nonceHash: string) => Promise<boolean>;
}

/** Better Auth's `verifyIdToken`. Anything thrown here is a refusal too. */
export const verifyIdToken =
  (settings: IdTokenSettings) => async (token: string, challenge?: string) => {
    if (!challenge) return false;
    const { payload } = await jwtVerify(token, settings.keys, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: [settings.clientId, ...settings.appAudiences],
      algorithms: ["RS256"],
      requiredClaims: ["iss", "sub", "aud", "exp", "iat"],
      maxTokenAge: "10m",
      clockTolerance: 30,
    });
    const bound =
      payload.nonce ===
      boundNoncePrefix + (await sha256(boundNonceText(settings.publicOrigin, challenge)));
    // Apps from before the binding send the challenge as it is. Taken only for
    // this server's own client, which other servers do not accept.
    const unbound =
      payload.nonce === challenge &&
      payload.aud === settings.clientId &&
      !settings.appAudiences.includes(settings.clientId);
    // Spent only by a token that is otherwise good.
    return (bound || unbound) && settings.take(await sha256(challenge));
  };

/** The audience a token says it is for, unverified: only to word a refusal. */
const claimedAudience = (token: unknown) => {
  if (typeof token !== "string") return null;
  try {
    const { aud } = decodeJwt(token);
    return typeof aud === "string" ? aud : null;
  } catch {
    return null;
  }
};

export const googleNonce = (settings: IdTokenSettings) =>
  ({
    id: "littleloop-google-nonce",
    hooks: {
      before: [
        {
          // Better Auth only says "invalid token"; a wrong audience is worth naming.
          matcher: (context) => context.path === "/sign-in/social",
          handler: createAuthMiddleware(async (ctx) => {
            const body = ctx.body as { idToken?: { token?: unknown } } | undefined;
            const audience = claimedAudience(body?.idToken?.token);
            if (
              audience === null ||
              audience === settings.clientId ||
              settings.appAudiences.includes(audience)
            ) {
              return;
            }
            ctx.context.logger.warn(
              `Google ID token refused: this server does not accept audience ${JSON.stringify(audience.slice(0, 200))}`,
            );
            throw new APIError("UNAUTHORIZED", {
              code: "audience_not_accepted",
              message: "This server does not accept Google sign-in from that app.",
            });
          }),
        },
      ],
    },
    endpoints: {
      googleNonce: createAuthEndpoint("/app/google/nonce", { method: "POST" }, async (ctx) => {
        const nonce = hex(crypto.getRandomValues(new Uint8Array(32)));
        await settings.keep(await sha256(nonce), Date.now() + nonceSeconds * 1000);
        // The client id is public: the browser flow shows it in its address.
        return ctx.json({ nonce, clientId: settings.clientId });
      }),
    },
  }) satisfies BetterAuthPlugin;
