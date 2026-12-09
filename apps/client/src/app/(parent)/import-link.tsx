import { Trans, useLingui } from "@lingui/react/macro";
import { linkMaxLength } from "@littleloop/shared/importing";
import { spacing } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import { useMember } from "../../account/Guard.tsx";
import { useBackend } from "../../backend/BackendProvider.tsx";
import { ApiError } from "../../backend/errors.ts";
import { Requires } from "../../backend/Requires.tsx";
import { Button } from "../../components/Button.tsx";
import { Field } from "../../components/Field.tsx";
import { Icon } from "../../components/Icon.tsx";
import { Page } from "../../components/Page.tsx";
import { Problem } from "../../components/Status.tsx";
import { Txt } from "../../components/Txt.tsx";
import { useRoomText } from "../../components/words.ts";
import { stagedLink } from "../../importing/staged.ts";
import { art } from "../../media/artwork.ts";
import { useBack } from "../../media/useLoad.ts";

/** Pasting a link, or looking at one shared to the app. */
function ImportLink() {
  const backend = useBackend();
  const { household } = useMember();
  const router = useRouter();
  const back = useBack("/parent");
  const { t } = useLingui();
  const roomText = useRoomText();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    void stagedLink.read().then((shared) => shared && setUrl(shared));
  }, []);

  const check = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const entry = await backend.importing.check(household?.id ?? "", url.trim());
      await stagedLink.drop();
      router.replace({ pathname: "/imports/[id]", params: { id: entry.id } });
    } catch (error) {
      setBusy(false);
      setProblem(
        (error instanceof ApiError && roomText(error.refusal.reason)) ||
          (error instanceof ApiError && error.status === 429
            ? t`You've checked a lot of links. Wait a little, then try again.`
            : t`We couldn't reach the server. Check your connection and try again.`),
      );
    }
  };

  return (
    <Page
      title={<Trans>Import a link</Trans>}
      onBack={() => {
        // Leaving is saying no to the shared link.
        void stagedLink.drop();
        back();
      }}
      footer={
        <>
          {problem && <Problem>{problem}</Problem>}
          <Button
            label={<Trans>Check link</Trans>}
            icon={(color) => <Icon name="link" color={color} />}
            busy={busy}
            disabled={url.trim() === ""}
            onPress={check}
          />
          <Button
            look="quiet"
            label={<Trans>Import status</Trans>}
            onPress={() => router.push("/imports")}
          />
        </>
      }
    >
      <Image source={art("import-link")} style={styles.picture} contentFit="contain" alt="" />
      <Txt style={styles.centred}>
        <Trans>Paste a link to a video from YouTube, Instagram or Facebook Reels.</Trans>
      </Txt>
      <Field
        label={t`Video link`}
        value={url}
        onChange={setUrl}
        maxLength={linkMaxLength}
        address
      />
      <Txt size="supporting" style={styles.centred}>
        <Trans>Only import videos you have the right to keep.</Trans>
      </Txt>
    </Page>
  );
}

export default function ImportLinkScreen() {
  return (
    <Requires capability="importer">
      <ImportLink />
    </Requires>
  );
}

const styles = StyleSheet.create({
  picture: { alignSelf: "center", width: 200, height: 160, marginTop: spacing.s },
  centred: { textAlign: "center" },
});
