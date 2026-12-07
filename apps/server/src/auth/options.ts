import { expo } from "@better-auth/expo";
import type { BetterAuthOptions, BetterAuthPlugin } from "better-auth";

export interface AuthSettings {
  readonly publicOrigin: string;
  readonly googleClientId: string;
  readonly googleClientSecret: string;
  /** `true` only for a verified, listed, active email. */
  readonly isAllowed: (email: string, emailVerified: boolean) => Promise<boolean>;
  /** Empty everywhere but the `dev` stage. */
  readonly extraPlugins: ReadonlyArray<BetterAuthPlugin>;
}

export const accountNotApproved = "account_not_approved";

/** Better Auth configuration, minus the database and the signing secret. */
export const authOptions = (settings: AuthSettings) =>
  ({
    appName: "LittleLoop",
    baseURL: settings.publicOrigin,
    basePath: "/api/auth",
    // `littleloop://` is the Android app's return URL.
    trustedOrigins: [settings.publicOrigin, "littleloop://"],
    emailAndPassword: { enabled: false },
    socialProviders: {
      google: {
        clientId: settings.googleClientId,
        clientSecret: settings.googleClientSecret,
        prompt: "select_account",
        // Only the redirect flow is used, on web and through the Expo plugin.
        disableIdTokenSignIn: true,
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
    plugins: [expo(), ...settings.extraPlugins],
  }) satisfies BetterAuthOptions;
