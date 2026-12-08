/**
 * Development only: signs in as a fake adult without Google, for end-to-end
 * checks. This module is bundled only into the `dev` stage's Worker.
 */
import type { GenericEndpointContext } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import * as Effect from "effect/Effect";
import { importJWK, type JWK, type JWTVerifyGetKey } from "jose";
import { addEntry } from "../allowlist.ts";
import { accountNotApproved } from "../not-approved.ts";
import type { DevAuth } from "./types.ts";

const email = (persona: string) => `${persona}@dev.littleloop.test`;

/**
 * Approved adults. `admin` gets its role the way a real one does, by being in
 * the dev stage's admin list (see the server's `dev` script).
 */
const listed = ["admin", "parent-a", "parent-b"];

/** `unlisted` exists to show the allowlist refusing someone. */
const personas = new Set([...listed, "unlisted"]);

/** Creates the fake adult's session, or `false` if the allowlist refuses. */
const signIn = async (ctx: GenericEndpointContext, persona: string) => {
  if (!personas.has(persona)) throw new APIError("BAD_REQUEST", { code: "unknown_persona" });
  const address = email(persona);
  // No allowlist check of its own: creating the user and creating the session
  // run the same hooks Google sign-in goes through.
  const found = await ctx.context.internalAdapter.findUserByEmail(address);
  const user =
    found?.user ??
    (await ctx.context.internalAdapter.createUser(
      { email: address, name: persona, emailVerified: true },
      { method: "admin" },
    ));
  const session = await ctx.context.internalAdapter.createSession(user.id);
  if (!session) return false;
  await setSessionCookie(ctx, { session, user });
  return true;
};

/**
 * What the Android app's browser shows instead of Google: pick a fake adult,
 * then carry on through the same hand-off a real sign-in takes.
 */
const chooser = () =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Development sign-in</title>
<body style="font:20px sans-serif;background:#FFF9F0;color:#221827;padding:24px">
<h1>Development sign-in</h1>
${[...personas]
  .map(
    (persona) =>
      `<p><a style="display:block;padding:18px;border-radius:12px;background:#47203F;color:#FFF9F0;text-align:center" href="/api/auth/dev/app-sign-in?persona=${persona}">${persona}</a></p>`,
  )
  .join("")}`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );

/**
 * Only Google can sign a real ID token, so trying the checks needs a key of our
 * own: `DEV_GOOGLE_JWK` is its public half. Every other check stays the same.
 */
const idTokenKeys =
  (jwk: string, google: JWTVerifyGetKey): JWTVerifyGetKey =>
  async (header, token) => {
    const local = jwk ? (JSON.parse(jwk) as JWK) : null;
    return local && header.kid === local.kid ? importJWK(local, "RS256") : google(header, token);
  };

export const devAuth: DevAuth | null = {
  idTokenKeys,
  seed: Effect.forEach(listed, (persona) => addEntry(email(persona)), { discard: true }),
  appSignInPage: chooser,
  plugin: {
    id: "littleloop-dev-sign-in",
    endpoints: {
      devSignIn: createAuthEndpoint("/dev/sign-in", { method: "POST" }, async (ctx) => {
        const persona = String((ctx.body as { persona?: unknown } | undefined)?.persona ?? "");
        if (!(await signIn(ctx, persona))) {
          throw new APIError("FORBIDDEN", { code: accountNotApproved });
        }
        return ctx.json({ email: email(persona) });
      }),
      devAppSignIn: createAuthEndpoint("/dev/app-sign-in", { method: "GET" }, async (ctx) => {
        const persona = String((ctx.query as { persona?: unknown } | undefined)?.persona ?? "");
        const origin = new URL(ctx.context.baseURL).origin;
        // The allowlist refuses by throwing; Google's callback redirects.
        const signedIn = await signIn(ctx, persona).catch(() => false);
        throw ctx.redirect(
          signedIn
            ? `${origin}/api/auth/app/handoff`
            : `${origin}/app/auth?error=${accountNotApproved}`,
        );
      }),
    },
  },
};
