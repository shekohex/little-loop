import { Trans, useLingui } from "@lingui/react/macro";
import { useLocalSearchParams } from "expo-router";
import { useMember } from "../../../../account/Guard.tsx";
import { useBackend } from "../../../../backend/BackendProvider.tsx";
import { AlbumForm } from "../../../../components/AlbumForm.tsx";
import { Loading, Unreachable } from "../../../../components/Status.tsx";
import { useBack, useLoad } from "../../../../media/useLoad.ts";
import { useToast } from "../../../../motion/Toast.tsx";

export default function EditAlbum() {
  const backend = useBackend();
  const { key } = useLocalSearchParams<{ key: string }>();
  const { household } = useMember();
  const householdId = household?.id ?? "";
  const back = useBack("/collections");
  const { t } = useLingui();
  const toast = useToast();
  const { data, error, reload } = useLoad(() => backend.library.album(householdId, key));

  if (!data) return error ? <Unreachable onRetry={reload} /> : <Loading />;

  return (
    <AlbumForm
      title={<Trans>Edit album</Trans>}
      action={<Trans>Save changes</Trans>}
      initial={data.album}
      onBack={back}
      onSave={async (input) => {
        await backend.library.updateAlbum(householdId, key, input);
        toast(t`Album saved`);
        back();
      }}
    />
  );
}
