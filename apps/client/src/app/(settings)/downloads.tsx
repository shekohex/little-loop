/** Screen 23. Only the Android app keeps videos; elsewhere this says so. */
import { Trans } from "@lingui/react/macro";
import { useBackend } from "../../backend/BackendProvider.tsx";
import { Requires } from "../../backend/Requires.tsx";
import { DownloadsManager } from "../../components/DownloadsManager.tsx";
import { Illustrated } from "../../components/Illustrated.tsx";
import { Page } from "../../components/Page.tsx";
import { useBack } from "../../media/useLoad.ts";

function DownloadsScreen() {
  const back = useBack("/settings");
  const { downloads } = useBackend();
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

export default function Downloads() {
  return (
    <Requires capability="offlineCopies">
      <DownloadsScreen />
    </Requires>
  );
}
