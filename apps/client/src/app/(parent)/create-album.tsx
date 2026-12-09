import { Trans, useLingui } from "@lingui/react/macro";
import { useRouter } from "expo-router";
import { useMember } from "../../account/Guard.tsx";
import { useBackend } from "../../backend/BackendProvider.tsx";
import { AlbumForm } from "../../components/AlbumForm.tsx";
import { useBack } from "../../media/useLoad.ts";
import { useToast } from "../../motion/Toast.tsx";

export default function CreateAlbum() {
  const backend = useBackend();
  const { household } = useMember();
  const router = useRouter();
  const back = useBack("/collections");
  const { t } = useLingui();
  const toast = useToast();

  return (
    <AlbumForm
      title={<Trans>Create album</Trans>}
      action={<Trans>Create album</Trans>}
      onBack={back}
      onSave={async (input, audience) => {
        const album = await backend.library.createAlbum(household?.id ?? "", input);
        if (backend.capabilities.multiChild && audience.length > 0) {
          await backend.library.setAlbumAudience(household?.id ?? "", album.key, audience);
        }
        toast(t`Album saved`);
        router.replace({ pathname: "/collections/[key]", params: { key: album.key } });
      }}
    />
  );
}
