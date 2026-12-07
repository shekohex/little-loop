import { Trans } from "@lingui/react/macro";
import { useLocalSearchParams } from "expo-router";
import { useMember } from "../../../../account/Guard.tsx";
import { api } from "../../../../api";
import { AlbumForm } from "../../../../components/AlbumForm.tsx";
import { Loading, Unreachable } from "../../../../components/Status.tsx";
import { useBack, useLoad } from "../../../../media/useLoad.ts";

export default function EditAlbum() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const { household } = useMember();
  const householdId = household?.id ?? "";
  const back = useBack("/collections");
  const { data, error, reload } = useLoad(() => api.album(householdId, key));

  if (!data) return error ? <Unreachable onRetry={reload} /> : <Loading />;

  return (
    <AlbumForm
      title={<Trans>Edit album</Trans>}
      action={<Trans>Save changes</Trans>}
      initial={data.album}
      onBack={back}
      onSave={async (input) => {
        await api.updateAlbum(householdId, key, input);
        back();
      }}
    />
  );
}
