/**
 * The parts of the parent screens that lead to the link importer. The store
 * build swaps this file for `ImportEntry.store.tsx`, which shows nothing, so the
 * importer's wording and calls are not in it.
 */
import { Plural, Trans } from "@lingui/react/macro";
import { spacing } from "@littleloop/ui-tokens";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { useMember } from "../account/Guard.tsx";
import { useBackend } from "../backend/BackendProvider.tsx";
import { Button } from "../components/Button.tsx";
import { Icon } from "../components/Icon.tsx";
import { Txt } from "../components/Txt.tsx";
import { useLoad } from "../media/useLoad.ts";
import { isMoving } from "./words.ts";

/** Parent home: a line saying links are arriving, when there are any. */
export function ImportsNotice({ notice }: { notice: object }) {
  const backend = useBackend();
  const router = useRouter();
  const { household } = useMember();
  const { importer } = backend.capabilities;
  const imports = useLoad(
    () => (importer ? backend.importing.list(household?.id ?? "") : Promise.resolve([])),
    (entries) => (entries.some(isMoving) ? 3000 : null),
  );
  const arriving = imports.data?.filter(isMoving).length ?? 0;
  if (!importer || (imports.data?.length ?? 0) === 0) return null;
  return (
    <Pressable role="button" style={notice} onPress={() => router.push("/imports")}>
      <Icon name="download" />
      <View style={styles.text}>
        <Txt weight="label">
          {arriving > 0 ? (
            <Plural
              value={arriving}
              one="# link is being imported"
              other="# links are being imported"
            />
          ) : (
            <Trans>Import status</Trans>
          )}
        </Txt>
      </View>
    </Pressable>
  );
}

/** Parent home: "Import a link". */
export function ImportLinkButton({ look }: { look: "outline" | "quiet" }) {
  const router = useRouter();
  const { importer } = useBackend().capabilities;
  if (!importer) return null;
  return (
    <Button
      look={look}
      label={look === "quiet" ? <Trans>Or import from a link</Trans> : <Trans>Import a link</Trans>}
      icon={(color) => <Icon name="link" color={color} />}
      onPress={() => router.push("/import-link")}
    />
  );
}

/** Library: "Import status". */
export function ImportStatusButton() {
  const router = useRouter();
  const { importer } = useBackend().capabilities;
  if (!importer) return null;
  return (
    <Button
      look="quiet"
      label={<Trans>Import status</Trans>}
      icon={(color) => <Icon name="download" color={color} />}
      onPress={() => router.push("/imports")}
    />
  );
}

const styles = StyleSheet.create({ text: { flex: 1, gap: spacing.xs } });
