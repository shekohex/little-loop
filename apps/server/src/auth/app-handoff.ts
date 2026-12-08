/**
 * How the Android app signs in with Google without a session ever travelling in
 * a link.
 *
 * The app makes a secret and opens `/api/auth/app/start` in the browser with its
 * SHA-256. Google comes back to `/api/auth/app/handoff`, which swaps the
 * browser's new session for a code that works once, for a minute, and sends it
 * to the app through the verified App Link `/app/auth?code=…`. Only the app that
 * holds the secret can exchange the code for a session of its own.
 */
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint, getSessionFromCtx } from "better-auth/api";
import { deleteSessionCookie, expireCookie, setSessionCookie } from "better-auth/cookies";
import { generateIdTokenNonce, generateState, getOAuthCallbackPath } from "better-auth/oauth2";
import * as Effect from "effect/Effect";
import { SqlClient } from "effect/sql";
import { accountNotApproved } from "./not-approved.ts";

export const handoffSeconds = 60;

export interface Handoff {
  readonly userId: string;
  readonly challenge: string;
  readonly expiresAt: number;
}

export const keepHandoff = Effect.fn("handoff.keep")(function* (
  codeHash: string,
  handoff: Handoff,
) {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`DELETE FROM app_handoff WHERE expires_at < ${Date.now()}`;
  yield* sql`
    INSERT INTO app_handoff (code_hash, user_id, challenge, expires_at)
    VALUES (${codeHash}, ${handoff.userId}, ${handoff.challenge}, ${handoff.expiresAt})`;
});

/** Reading a code is spending it, whether or not the rest then holds. */
export const takeHandoff = Effect.fn("handoff.take")(function* (codeHash: string) {
  const sql = yield* SqlClient.SqlClient;
  const [row] = yield* sql<{ user_id: string; challenge: string; expires_at: number }>`
    DELETE FROM app_handoff WHERE code_hash = ${codeHash}
    RETURNING user_id, challenge, expires_at`;
  return row ? { userId: row.user_id, challenge: row.challenge, expiresAt: row.expires_at } : null;
});

export interface HandoffSettings {
  readonly publicOrigin: string;
  readonly keep: (codeHash: string, handoff: Handoff) => Promise<unknown>;
  readonly take: (codeHash: string) => Promise<Handoff | null>;
  /** Stands in for Google on the `dev` stage; `null` everywhere else. */
  readonly signInPage: (() => Response) | null;
}

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");

const sha256 = async (value: string) =>
  base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));

/** 32 random bytes, or their SHA-256, in base64url. */
const isKey = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);

const cookieName = "app_handoff";

export const appHandoff = (settings: HandoffSettings) => {
  const { publicOrigin } = settings;
  return {
    id: "littleloop-app-handoff",
    endpoints: {
      appStart: createAuthEndpoint("/app/start", { method: "GET" }, async (ctx) => {
        const challenge = (ctx.query as { challenge?: unknown } | undefined)?.challenge;
        if (!isKey(challenge)) throw new APIError("BAD_REQUEST", { code: "invalid_challenge" });
        // Signed, so the code made later is only ever for the app that started.
        const cookie = ctx.context.createAuthCookie(cookieName, { maxAge: 600 });
        await ctx.setSignedCookie(cookie.name, challenge, ctx.context.secret, cookie.attributes);
        if (settings.signInPage) return settings.signInPage();

        const provider = ctx.context.socialProviders.find(({ id }) => id === "google");
        if (!provider) throw new APIError("INTERNAL_SERVER_ERROR");
        // What `/sign-in/social` does, from a plain navigation: the browser
        // that opens this gets the state cookie Google's return is checked against.
        ctx.body = {
          callbackURL: `${publicOrigin}/api/auth/app/handoff`,
          errorCallbackURL: `${publicOrigin}/app/auth`,
        };
        const idTokenNonce = generateIdTokenNonce(provider);
        const { codeVerifier, state } = await generateState(ctx, { idTokenNonce });
        const url = await provider.createAuthorizationURL({
          state,
          codeVerifier,
          idTokenNonce,
          redirectURI: `${ctx.context.baseURL}${getOAuthCallbackPath(provider)}`,
        });
        throw ctx.redirect(url.toString());
      }),

      appHandoff: createAuthEndpoint("/app/handoff", { method: "GET" }, async (ctx) => {
        const cookie = ctx.context.createAuthCookie(cookieName);
        const challenge = await ctx.getSignedCookie(cookie.name, ctx.context.secret);
        const found = await getSessionFromCtx(ctx);
        expireCookie(ctx, cookie);
        if (!isKey(challenge) || !found) {
          throw ctx.redirect(`${publicOrigin}/app/auth?error=sign_in_failed`);
        }
        const code = base64url(crypto.getRandomValues(new Uint8Array(32)));
        await settings.keep(await sha256(code), {
          userId: found.user.id,
          challenge,
          expiresAt: Date.now() + handoffSeconds * 1000,
        });
        // The browser keeps nothing: the app gets a sign-in of its own.
        await ctx.context.internalAdapter.deleteSession(found.session.token);
        deleteSessionCookie(ctx);
        throw ctx.redirect(`${publicOrigin}/app/auth?code=${code}`);
      }),

      appExchange: createAuthEndpoint("/app/exchange", { method: "POST" }, async (ctx) => {
        const { code, verifier } = (ctx.body ?? {}) as { code?: unknown; verifier?: unknown };
        const refused = () => new APIError("UNAUTHORIZED", { code: "invalid_code" });
        if (!isKey(code) || !isKey(verifier)) throw refused();
        const handoff = await settings.take(await sha256(code));
        if (
          !handoff ||
          handoff.expiresAt <= Date.now() ||
          handoff.challenge !== (await sha256(verifier))
        ) {
          throw refused();
        }
        const user = await ctx.context.internalAdapter.findUserById(handoff.userId);
        // The allowlist is asked again as the session is made.
        const session = user ? await ctx.context.internalAdapter.createSession(user.id) : null;
        if (!user || !session) throw new APIError("FORBIDDEN", { code: accountNotApproved });
        await setSessionCookie(ctx, { session, user });
        return ctx.json({ signedIn: true });
      }),
    },
  } satisfies BetterAuthPlugin;
};
