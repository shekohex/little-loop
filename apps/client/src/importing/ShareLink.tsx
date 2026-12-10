/**
 * A link shared to the app: `/share?text=…` on the web, `?shared=<base64>` from the Android
 * share sheet. It is only put aside
 * here: a parent has to be signed in and enter the PIN before anything is asked
 * of the server. The store build has no importer and no text in its share sheet,
 * so it swaps this file for one that goes back to the start.
 */
import { Trans } from "@lingui/react/macro";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { useAccount } from "../account/AccountProvider.tsx";
import { homeFor } from "../account/Guard.tsx";
import { Requires } from "../backend/Requires.tsx";
import { Button } from "../components/Button.tsx";
import { Illustrated } from "../components/Illustrated.tsx";
import { Page } from "../components/Page.tsx";
import { Loading, Unreachable } from "../components/Status.tsx";
import { stagedLink } from "./staged.ts";

/** The activity writes the shared text as base64, so its percent signs arrive as they were. */
const decoded = (text: string) => {
  try {
    const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
    return new TextDecoder().decode(
      Uint8Array.from(binary, (character) => character.charCodeAt(0)),
    );
  } catch {
    return "";
  }
};

function Share() {
  const { account, unlocked, refresh } = useAccount();
  const router = useRouter();
  const { text, shared } = useLocalSearchParams<{ text?: string; shared?: string }>();
  const [found, setFound] = useState<boolean | null>(null);

  useEffect(() => {
    setFound(null);
    const sharedText = shared ? decoded(shared) : (text ?? "");
    void stagedLink.keep(sharedText).then((url) => setFound(url !== null));
  }, [text, shared]);

  if (found === null || account.status === "loading") return <Loading />;
  if (account.status === "unreachable") return <Unreachable onRetry={refresh} />;

  const parent = account.status === "member" && account.household?.childSetupDone && account.hasPin;
  if (found && parent) {
    return <Redirect href={unlocked ? "/import-link" : "/unlock?next=/import-link"} />;
  }

  const leave = () => {
    void stagedLink.drop();
    router.replace(homeFor(account));
  };

  return (
    <Page
      title={<Trans>Import a link</Trans>}
      footer={
        <>
          {found && account.status !== "paired" && (
            // The link waits while the adult signs in or finishes setting up.
            <Button
              label={<Trans>Continue</Trans>}
              onPress={() => router.replace(homeFor(account))}
            />
          )}
          <Button look="outline" label={<Trans>Cancel</Trans>} onPress={leave} />
        </>
      }
    >
      <Illustrated
        picture="import-link"
        title={found ? <Trans>A parent needs to sign in</Trans> : <Trans>No link to import</Trans>}
        detail={
          !found ? (
            <Trans>Share a video's link from YouTube, Instagram or Facebook.</Trans>
          ) : account.status === "paired" ? (
            <Trans>This is a child's device. Import links from a parent's phone.</Trans>
          ) : (
            <Trans>Sign in first, then open "Import a link" to continue.</Trans>
          )
        }
      />
    </Page>
  );
}

export function ShareLink() {
  return (
    <Requires capability="importer">
      <Share />
    </Requires>
  );
}
