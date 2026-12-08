/** Screen 23. Only the Android app keeps videos; elsewhere this says so. */
import { Trans } from "@lingui/react/macro";
import { DownloadsManager } from "../../components/DownloadsManager.tsx";
import { Illustrated } from "../../components/Illustrated.tsx";
import { Page } from "../../components/Page.tsx";
import { downloads } from "../../downloads";
import { useBack } from "../../media/useLoad.ts";

export default function Downloads() {
  const back = useBack("/settings");
  if (downloads.supported) return <DownloadsManager onBack={back} />;
  return (
    <Page title={<Trans>Offline downloads</Trans>} onBack={back}>
      <Illustrated
        picture="offline-saved"
        title={<Trans>Downloads work in the Android app</Trans>}
        detail={
          <Trans>
            On iPhone and in the browser, videos play while there is an internet connection.
          </Trans>
        }
      />
    </Page>
  );
}
