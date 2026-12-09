/**
 * Where something shared to the app arrives (`littleloop://share?text=…`). The
 * link is only put aside here: a parent has to be signed in and enter the PIN
 * before anything is asked of the server.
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
import { stagedLink } from "../importing/staged.ts";
import { dropSharedFile, stageSharedFile } from "../upload/sharedFile";

function Share() {
  const { account, unlocked, refresh } = useAccount();
  const router = useRouter();
  const { text } = useLocalSearchParams<{ text?: string }>();
  const [found, setFound] = useState<boolean | null>(null);

  useEffect(() => {
    setFound(null);
    void stagedLink.keep(text ?? "").then((url) => setFound(url !== null));
  }, [text]);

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

/** A video file shared from another app: copied in, then added like a picked one. */
function ShareVideo() {
  const { account, unlocked, refresh } = useAccount();
  const router = useRouter();
  const { file, name } = useLocalSearchParams<{ file: string; name?: string }>();
  const [state, setState] = useState<"copying" | "ready" | "unreadable">("copying");

  useEffect(() => {
    let gone = false;
    setState("copying");
    void stageSharedFile(file, name).then((ok) => {
      if (!gone) setState(ok ? "ready" : "unreadable");
    });
    return () => {
      gone = true;
    };
  }, [file, name]);

  if (state === "copying" || account.status === "loading") return <Loading />;
  if (account.status === "unreachable") return <Unreachable onRetry={refresh} />;

  const parent = account.status === "member" && account.household?.childSetupDone && account.hasPin;
  if (state === "ready" && parent) {
    return <Redirect href={unlocked ? "/add-video" : "/unlock?next=/add-video"} />;
  }

  return (
    <Page
      title={<Trans>Add a video</Trans>}
      footer={
        <Button
          look="outline"
          label={<Trans>Cancel</Trans>}
          onPress={() => {
            dropSharedFile();
            router.replace(homeFor(account));
          }}
        />
      }
    >
      <Illustrated
        picture="import-link"
        title={
          state === "unreadable" ? (
            <Trans>We couldn't read that video</Trans>
          ) : account.status === "paired" ? (
            <Trans>This is a child's device</Trans>
          ) : (
            <Trans>Finish setting up first</Trans>
          )
        }
        detail={
          state === "unreadable" ? (
            <Trans>Try sharing it again, or choose it from "Add a video".</Trans>
          ) : account.status === "paired" ? (
            <Trans>Add videos from a parent's phone.</Trans>
          ) : (
            <Trans>Set up your household and PIN, then share the video again.</Trans>
          )
        }
      />
    </Page>
  );
}

export default function ShareScreen() {
  const { file } = useLocalSearchParams<{ file?: string }>();
  if (file) return <ShareVideo />;
  return (
    <Requires capability="importer">
      <Share />
    </Requires>
  );
}
