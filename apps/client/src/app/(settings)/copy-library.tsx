/**
 * Copy my library: put this device's videos on the server, or bring the server's
 * published videos here. Optional, behind the PIN, and never a move: the source is
 * not touched. It shows progress, can be cancelled, and carries on after an
 * interruption instead of starting over. See `library-copy/copy.native.ts`.
 */
import { Plural, Trans } from "@lingui/react/macro";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { StyleSheet, View } from "react-native";
import { useAccount } from "../../account/AccountProvider.tsx";
import { useBackend } from "../../backend/BackendProvider.tsx";
import { Button } from "../../components/Button.tsx";
import { Icon } from "../../components/Icon.tsx";
import { Page } from "../../components/Page.tsx";
import { Problem } from "../../components/Status.tsx";
import { Txt } from "../../components/Txt.tsx";
import { copyLibrary, copySupported } from "../../library-copy/copy";
import type { CopyContext, CopyDirection, CopySummary } from "../../library-copy/types.ts";
import { bytes } from "../../media/format.ts";
import { useBack } from "../../media/useLoad.ts";
import { ProgressBar } from "../../motion/ProgressBar.tsx";

function DirectionCard({
  direction,
  context,
  title,
  detail,
  busyElsewhere,
}: {
  direction: CopyDirection;
  context: CopyContext;
  title: React.ReactNode;
  detail: React.ReactNode;
  busyElsewhere: boolean;
}) {
  const state = useSyncExternalStore(copyLibrary.subscribe, () => copyLibrary.progress(direction));
  const [summary, setSummary] = useState<CopySummary | null>(null);
  const [unreachable, setUnreachable] = useState(false);

  const load = useCallback(() => {
    setUnreachable(false);
    void copyLibrary.summary(direction, context).then(setSummary, () => setUnreachable(true));
  }, [direction, context]);
  // Again whenever a run ends, so the counts and the button are what is true now.
  useEffect(() => {
    if (state.phase !== "running") load();
  }, [state.phase, load]);

  const running = state.phase === "running";
  const pending = summary?.pending ?? 0;
  const percent =
    state.total > 0 ? Math.round(((state.done + state.failed) / state.total) * 100) : 0;
  const label = running ? (
    <Trans>Copying…</Trans>
  ) : summary?.interrupted ? (
    <Trans>Carry on copying</Trans>
  ) : summary && summary.copied > 0 ? (
    <Trans>Copy what is new</Trans>
  ) : (
    <Trans>Copy my videos</Trans>
  );

  return (
    <View style={styles.card}>
      <Txt size="childLabel" weight="heading" role="heading">
        {title}
      </Txt>
      <Txt size="supporting">{detail}</Txt>

      {unreachable ? (
        <Problem>
          <Trans>We couldn't reach the server. Check your connection and try again.</Trans>
        </Problem>
      ) : summary ? (
        <Txt weight="label">
          <Plural value={summary.eligible} one="# video to copy" other="# videos to copy" />
          {summary.copied > 0 && (
            <>
              {" · "}
              <Trans>{summary.copied} already copied</Trans>
            </>
          )}
        </Txt>
      ) : null}

      {running && (
        <View style={styles.progress} role="status">
          <ProgressBar percent={percent} label={`${percent}%`} />
          <Txt size="supporting" weight="label">
            <Trans>
              {state.done} of {state.total} done
            </Trans>
            {state.waiting > 0 && (
              <>
                {" · "}
                <Plural
                  value={state.waiting}
                  one="# is being prepared"
                  other="# are being prepared"
                />
              </>
            )}
          </Txt>
          {state.current && (
            <Txt size="supporting" numberOfLines={1}>
              {state.current.name} · {bytes(state.current.sent)} / {bytes(state.current.size)}
            </Txt>
          )}
        </View>
      )}

      {!running && state.phase === "done" && (
        <View style={styles.row}>
          <Icon name="check" color={colors.brandPlum} />
          <Txt weight="label" role="status">
            <Trans>Done. Everything was copied.</Trans>
          </Txt>
        </View>
      )}
      {!running && state.phase === "stopped" && (
        <Problem>
          {state.problem === "unreachable" ? (
            <Trans>
              The copy stopped because the server could not be reached. Carry on when you are back
              online.
            </Trans>
          ) : state.problem === "full" ? (
            <Trans>The server has no room for more videos.</Trans>
          ) : (
            <Trans>The copy is paused. Carry on whenever you like: what was copied is kept.</Trans>
          )}
        </Problem>
      )}
      {!running && (state.failed > 0 || state.problem === "refused") && (
        <Problem>
          <Plural
            value={state.failed}
            one="# video couldn't be copied. It was left where it is."
            other="# videos couldn't be copied. They were left where they are."
          />
        </Problem>
      )}
      {!running && state.phase === "failed" && state.problem === "no-library" && (
        <Problem>
          <Trans>There is no library on this device yet.</Trans>
        </Problem>
      )}

      {running ? (
        <Button
          look="outline"
          label={<Trans>Cancel</Trans>}
          onPress={() => void copyLibrary.cancel()}
        />
      ) : (
        <Button
          label={label}
          disabled={busyElsewhere || !summary || (pending === 0 && !summary.interrupted)}
          onPress={() => copyLibrary.start(direction, context)}
        />
      )}
    </View>
  );
}

export default function CopyLibrary() {
  const back = useBack("/settings");
  const backend = useBackend();
  const { account } = useAccount();
  const householdId = account.status === "member" ? (account.member.householdId ?? "") : "";
  const [context] = useState<CopyContext>(() => ({
    remote: backend,
    origin: backend.server.origin,
    householdId,
  }));
  const running = useSyncExternalStore(copyLibrary.subscribe, copyLibrary.running);

  return (
    <Page title={<Trans>Copy my library</Trans>} onBack={back}>
      {!copySupported ? (
        <Txt>
          <Trans>Copying a library is available in the Android app.</Trans>
        </Txt>
      ) : (
        <>
          <Txt style={styles.centred}>
            <Trans>
              Copy videos between this device and your server. Nothing is moved or deleted: the
              originals stay where they are, and videos already copied are skipped next time. If the
              copy stops, start it again and it carries on.
            </Trans>
          </Txt>
          <DirectionCard
            direction="to-server"
            context={context}
            busyElsewhere={running === "to-device"}
            title={<Trans>From this device to my server</Trans>}
            detail={
              <Trans>
                Videos, thumbnails, albums and what is in each album. Which child sees which album
                stays on this device.
              </Trans>
            }
          />
          <DirectionCard
            direction="to-device"
            context={context}
            busyElsewhere={running === "to-server"}
            title={<Trans>From my server to this device</Trans>}
            detail={
              <Trans>
                Published videos and their albums. Drafts and hidden videos stay on the server.
              </Trans>
            }
          />
        </>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  centred: { textAlign: "center" },
  card: {
    gap: spacing.s,
    padding: spacing.m,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: "#22182718",
  },
  progress: { gap: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.s },
});
