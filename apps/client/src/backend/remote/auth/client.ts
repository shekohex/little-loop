import { createAuthClient } from "better-auth/react";

/** Web: same origin as the app, with an HTTP-only session cookie. */
export const authClient = createAuthClient({ basePath: "/api/auth" });
