/**
 * Where something shared to the app arrives: video files (`littleloop://share?videos=…`, which only
 * says some are waiting), or in the full build a link (`?text=…`, see `importing/ShareLink.tsx`).
 */
import { Trans } from "@lingui/react/macro";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { useAccount } from "../account/AccountProvider.tsx";
import { homeFor } from "../account/Guard.tsx";
import { Button } from "../components/Button.tsx";
import { Illustrated } from "../components/Illustrated.tsx";
import { Page } from "../components/Page.tsx";
import { Loading, Unreachable } from "../components/Status.tsx";
import { ShareLink } from "../importing/ShareLink.tsx";
import { dropSharedFiles } from "../upload/sharedFile";

/**
 * Video files shared from another app. They are copied only by `add-video`, which
 * is behind the PIN: here nothing is read, and a device that is not a parent's
 * lets go of them at once.
 */
function ShareVideo() {
  const { account, unlocked, refresh } = useAccount();
  const router = useRouter();
  const parent = account.status === "member" && account.household?.childSetupDone && account.hasPin;
  const refused = !parent && account.status !== "loading" && account.status !== "unreachable";

  useEffect(() => {
    if (refused) dropSharedFiles();
  }, [refused]);

  if (account.status === "loading") return <Loading />;
  if (account.status === "unreachable") return <Unreachable onRetry={refresh} />;
  if (parent) return <Redirect href={unlocked ? "/add-video" : "/unlock?next=/add-video"} />;

  return (
    <Page
      title={<Trans>Add a video</Trans>}
      footer={
        <Button
          look="outline"
          label={<Trans>Cancel</Trans>}
          onPress={() => router.replace(homeFor(account))}
        />
      }
    >
      <Illustrated
        picture="import-link"
        title={
          account.status === "paired" ? (
            <Trans>This is a child's device</Trans>
          ) : (
            <Trans>Finish setting up first</Trans>
          )
        }
        detail={
          account.status === "paired" ? (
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
  const { videos } = useLocalSearchParams<{ videos?: string }>();
  if (videos) return <ShareVideo />;
  return <ShareLink />;
}
