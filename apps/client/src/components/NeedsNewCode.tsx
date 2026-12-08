import { Trans } from "@lingui/react/macro";
import { useRouter } from "expo-router";
import { Button } from "./Button.tsx";
import { GrownUpsBadge } from "./GrownUpsBadge.tsx";
import { Illustrated } from "./Illustrated.tsx";
import { Page } from "./Page.tsx";

/** A child device's PIN is set or replaced only with a fresh pairing code. */
export function NeedsNewCode() {
  const router = useRouter();
  return (
    <Page
      onBack={() => router.replace("/albums")}
      footer={
        <>
          <Button
            label={<Trans>Enter a pairing code</Trans>}
            onPress={() => router.push("/pair")}
          />
          <Button
            look="quiet"
            label={<Trans>Back to videos</Trans>}
            onPress={() => router.replace("/albums")}
          />
        </>
      }
    >
      <GrownUpsBadge />
      <Illustrated
        picture="pending-access"
        title={<Trans>Pair this device again</Trans>}
        detail={
          <Trans>
            To set a PIN here, make a new pairing code on your own device, under Settings, then
            Paired devices.
          </Trans>
        }
      />
    </Page>
  );
}
