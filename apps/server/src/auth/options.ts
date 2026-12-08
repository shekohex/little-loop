import type { BetterAuthOptions, BetterAuthPlugin } from "better-auth";
import { accountNotApproved } from "./not-approved.ts";
import { authBasePath, disabledAuthPaths } from "./surface.ts";

export interface AuthSettings {
  readonly publicOrigin: string;
  readonly googleClientId: string;
  readonly googleClientSecret: string;
  /** `true` only for a verified, listed, active email. */
  readonly isAllowed: (email: string, emailVerified: boolean) => Promise<boolean>;
  /** Checks the ID token Android's own sign-in sends (`google-id-token.ts`). */
  readonly verifyIdToken: (token: string, nonce?: string) => Promise<boolean>;
  /** The Android sign-in routes, and on the `dev` stage the fake sign-in. */
  readonly plugins: ReadonlyArray<BetterAuthPlugin>;
}

const noProviderTokens = {
  accessToken: null,
  refreshToken: null,
  idToken: null,
  accessTokenExpiresAt: null,
  refreshTokenExpiresAt: null,
};

/** Better Auth configuration, minus the database and the signing secret. */
export const authOptions = (settings: AuthSettings) =>
  ({
    appName: "LittleLoop",
    baseURL: settings.publicOrigin,
    basePath: authBasePath,
    disabledPaths: disabledAuthPaths,
    // Where a failed sign-in lands when it names nowhere else: our own page.
    onAPIError: { errorURL: `${settings.publicOrigin}/` },
    // Nothing returns to a custom scheme: the Android app signs in with an ID
    // token (`google-id-token.ts`) or through `app-handoff.ts`, so no session
    // can be asked into a `littleloop://` link.
    trustedOrigins: [settings.publicOrigin],
    emailAndPassword: { enabled: false },
    socialProviders: {
      google: {
        clientId: settings.googleClientId,
        clientSecret: settings.googleClientSecret,
        prompt: "select_account",
        // Web uses the redirect flow, which does not come through here.
        verifyIdToken: settings.verifyIdToken,
      },
    },
    user: {
      // Runs before user creation, account linking and every OAuth sign-in.
      validateUserInfo: async ({ user }) => {
        const allowed = await settings.isAllowed(user.email ?? "", user.emailVerified === true);
        return allowed ? undefined : { error: accountNotApproved };
      },
    },
    databaseHooks: {
      // Google is only asked who someone is. Its tokens are never used again,
      // so none is kept, including any a client sends along with an ID token.
      account: {
        create: { before: async (account) => ({ data: { ...account, ...noProviderTokens } }) },
        update: { before: async (account) => ({ data: { ...account, ...noProviderTokens } }) },
      },
      session: {
        create: {
          before: async (session, context) => {
            const user = await context?.context.internalAdapter.findUserById(session.userId);
            if (!user || !(await settings.isAllowed(user.email, user.emailVerified))) return false;
            return undefined;
          },
        },
      },
    },
    rateLimit: { enabled: true },
    advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
    telemetry: { enabled: false },
    plugins: [...settings.plugins],
  }) satisfies BetterAuthOptions;
