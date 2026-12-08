/**
 * The only Better Auth routes this app calls. Better Auth serves dozens more,
 * among them ones that hand out the provider's tokens, link accounts and edit
 * users; none of those reaches it.
 */
const used: ReadonlySet<string> = new Set([
  "GET /get-session",
  "POST /sign-in/social",
  "POST /sign-out",
  // Google returns by redirect, or by form post.
  "GET /callback/google",
  "POST /callback/google",
  // Android's own sign-in (`google-id-token.ts`) and browser one (`app-handoff.ts`).
  "POST /app/google/nonce",
  "GET /app/start",
  "GET /app/handoff",
  "POST /app/exchange",
]);

const usedInDevelopment: ReadonlySet<string> = new Set([
  "POST /dev/sign-in",
  "GET /dev/app-sign-in",
]);

export const authBasePath = "/api/auth";

export const isUsedAuthRoute = (stage: string, method: string, pathname: string) => {
  const route = `${method} ${pathname.slice(authBasePath.length)}`;
  return used.has(route) || (stage === "dev" && usedInDevelopment.has(route));
};

/**
 * Switched off inside Better Auth as well, in case anything ever reaches it
 * without passing the list above.
 */
export const disabledAuthPaths = [
  "/get-access-token",
  "/refresh-token",
  "/account-info",
  "/link-social",
  "/unlink-account",
  "/list-accounts",
  "/list-sessions",
  "/revoke-session",
  "/revoke-sessions",
  "/revoke-other-sessions",
  "/update-session",
  "/update-user",
  "/delete-user",
  "/delete-user/callback",
  "/change-email",
  "/change-password",
  "/set-password",
  "/verify-password",
  "/request-password-reset",
  "/reset-password",
  "/send-verification-email",
  "/verify-email",
  "/sign-in/email",
  "/sign-up/email",
  "/ok",
  "/error",
];
