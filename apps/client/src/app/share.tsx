/**
 * Where something shared to the app arrives: video files (`littleloop://share?files=…`), or in the
 * full build a link (`?text=…`, see `importing/ShareLink.tsx`).
 */
import { Trans } from "@lingui/react/macro";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { useAccount } from "../account/AccountProvider.tsx";
import { homeFor } from "../account/Guard.tsx";
import { Button } from "../components/Button.tsx";
import { Illustrated } from "../components/Illustrated.tsx";
import { Page } from "../components/Page.tsx";
import { Loading, Unreachable } from "../components/Status.tsx";
import { ShareLink } from "../importing/ShareLink.tsx";
import { dropSharedFiles, type SharedItem, stageSharedFiles } from "../upload/sharedFile";

/** What the activity wrote, base64 of a JSON list; anything else in the address is ignored. */
const itemsOf = (files: string): SharedItem[] => {
  try {
    const text = atob(files.replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(text, (character) => character.charCodeAt(0));
    const list: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return Array.isArray(list)
      ? list.filter((item): item is SharedItem => typeof item?.uri === "string")
      : [];
  } catch {
    return [];
  }
};

/** Video files shared from another app: copied in, then added like picked ones. */
function ShareVideo() {
  const { account, unlocked, refresh } = useAccount();
  const router = useRouter();
  const { files } = useLocalSearchParams<{ files: string }>();
  const items = useMemo(() => itemsOf(files), [files]);
  const [state, setState] = useState<"copying" | "ready" | "unreadable">("copying");

  useEffect(() => {
    let gone = false;
    setState("copying");
    void stageSharedFiles(items).then((ok) => {
      if (!gone) setState(ok ? "ready" : "unreadable");
    });
    return () => {
      gone = true;
    };
  }, [items]);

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
            dropSharedFiles();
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
  const { files } = useLocalSearchParams<{ files?: string }>();
  if (files) return <ShareVideo />;
  return <ShareLink />;
}
