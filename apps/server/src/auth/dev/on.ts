/**
 * Development only: signs in as a fake adult without Google, for end-to-end
 * checks. This module is bundled only into the `dev` stage's Worker.
 */
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import * as Effect from "effect/Effect";
import { addEntry } from "../allowlist.ts";
import { accountNotApproved } from "../options.ts";
import type { DevAuth } from "./types.ts";

const email = (persona: string) => `${persona}@dev.littleloop.test`;

/**
 * Approved adults. `admin` gets its role the way a real one does, by being in
 * the dev stage's admin list (see the server's `dev` script).
 */
const listed = ["admin", "parent-a", "parent-b"];

/** `unlisted` exists to show the allowlist refusing someone. */
const personas = new Set([...listed, "unlisted"]);

export const devAuth: DevAuth | null = {
  seed: Effect.forEach(listed, (persona) => addEntry(email(persona)), { discard: true }),
  plugin: {
    id: "littleloop-dev-sign-in",
    endpoints: {
      devSignIn: createAuthEndpoint("/dev/sign-in", { method: "POST" }, async (ctx) => {
        const persona = String((ctx.body as { persona?: unknown } | undefined)?.persona ?? "");
        if (!personas.has(persona)) throw new APIError("BAD_REQUEST", { code: "unknown_persona" });
        const address = email(persona);
        // No allowlist check of its own: creating the user and creating the
        // session run the same hooks Google sign-in goes through.
        const found = await ctx.context.internalAdapter.findUserByEmail(address);
        const user =
          found?.user ??
          (await ctx.context.internalAdapter.createUser(
            { email: address, name: persona, emailVerified: true },
            { method: "admin" },
          ));
        const session = await ctx.context.internalAdapter.createSession(user.id);
        if (!session) throw new APIError("FORBIDDEN", { code: accountNotApproved });
        await setSessionCookie(ctx, { session, user });
        return ctx.json({ email: address });
      }),
    },
  },
};
