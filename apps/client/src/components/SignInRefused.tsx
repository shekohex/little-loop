import { Trans } from "@lingui/react/macro";
import type { SignInRefusal } from "../backend/types.ts";
import { Problem } from "./Status.tsx";

/** Why a server will not take a Google sign-in from this app, in a parent's words. */
export function SignInRefused({ reason }: { reason: SignInRefusal }) {
  return (
    <Problem>
      {reason === "server-outdated" ? (
        <Trans>
          This server needs an update before this app can sign in with Google. Ask whoever runs it.
        </Trans>
      ) : (
        <Trans>Whoever runs this server has turned off Google sign-in from this app.</Trans>
      )}
    </Problem>
  );
}
