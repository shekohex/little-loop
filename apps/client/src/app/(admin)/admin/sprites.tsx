/**
 * Sprite packs: the app's animations, shipped from here. Upload a zip, look at
 * it moving, then turn it on for one slot or for all it draws.
 */
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import type { AdminSpritePack, AdminSprites } from "@littleloop/shared";
import { spriteLimits, spriteSlots } from "@littleloop/shared/sprites";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useBackend } from "../../../backend/BackendProvider.tsx";
import { ApiError } from "../../../backend/errors.ts";
import { AdminShell } from "../../../components/admin/AdminShell.tsx";
import { Card, Confirm, Pill, SmallButton, useChange } from "../../../components/admin/parts.tsx";
import { useRefusal, useSlotName } from "../../../components/admin/sprite-words.ts";
import { ltr, useWhen } from "../../../components/admin/words.ts";
import { Button } from "../../../components/Button.tsx";
import { Icon } from "../../../components/Icon.tsx";
import { Loading, Problem, Unreachable } from "../../../components/Status.tsx";
import { Txt } from "../../../components/Txt.tsx";
import { useLocale } from "../../../locale/LocaleProvider.tsx";
import { bytes } from "../../../media/format.ts";
import { useLoad } from "../../../media/useLoad.ts";
import { useToast } from "../../../motion/Toast.tsx";
import { SheetPlayer, Sprite } from "../../../sprites/Sprite.tsx";
import { refreshSprites } from "../../../sprites/store.ts";
import { pickZip } from "../../../upload/source";

const packKey = (pack: { id: string; version: number }) => `${pack.id}@${pack.version}`;

function Upload({ onUploaded }: { onUploaded: () => void }) {
  const backend = useBackend();
  const { t } = useLingui();
  const toast = useToast();
  const refusal = useRefusal();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ reason: string; detail: string } | null>(null);

  const upload = async () => {
    const file = await pickZip();
    if (!file) return;
    setProblem(null);
    if (file.size > spriteLimits.packBytes) {
      return setProblem({ reason: "too-large", detail: file.name });
    }
    setBusy(true);
    try {
      await backend.admin.uploadSpritePack(file.blob ?? (await file.read(0, file.size)));
      toast(t`Pack uploaded`);
      onUploaded();
    } catch (cause) {
      const said = cause instanceof ApiError ? cause.refusal : {};
      setProblem({
        reason: said.reason ?? "",
        detail: (said as { detail?: string }).detail ?? "",
      });
    }
    setBusy(false);
  };

  return (
    <Card title={<Trans>Add a pack</Trans>} icon="upload">
      <Txt>
        <Trans>
          A zip of 20 MB or less with pack.json and its pictures. It is checked by the media
          processor before anything is kept.
        </Trans>
      </Txt>
      {problem && (
        <View role="alert" style={styles.refused}>
          <Txt weight="label">{refusal(problem.reason)}</Txt>
          {problem.detail !== "" && <Txt size="supporting">{ltr(problem.detail)}</Txt>}
        </View>
      )}
      <Button
        label={<Trans>Upload a zip</Trans>}
        icon={(color) => <Icon name="upload" color={color} />}
        busy={busy}
        onPress={upload}
      />
    </Card>
  );
}

/** What every slot shows now, and the way back to the app's own art. */
function Slots({ data, onChanged }: { data: AdminSprites; onChanged: () => void }) {
  const backend = useBackend();
  const { t } = useLingui();
  const { locale } = useLocale();
  const slotName = useSlotName();
  const { busy, problem, run } = useChange();
  const packs = new Map(data.packs.map((pack) => [packKey(pack), pack]));
  const active = new Map(data.active.map((entry) => [entry.slot, entry]));

  return (
    <Card title={<Trans>What the app shows now</Trans>} icon="sparkles">
      {problem && <Problem>{problem}</Problem>}
      <View style={styles.grid}>
        {spriteSlots.map((slot) => {
          const entry = active.get(slot);
          const pack = entry && packs.get(packKey({ id: entry.packId, version: entry.version }));
          const name = slotName(slot);
          return (
            <View key={slot} style={styles.tile}>
              <Sprite slot={slot} size={96} preview />
              <Txt weight="label" style={styles.centred}>
                {name}
              </Txt>
              <Txt size="supporting" style={styles.centred}>
                {entry ? (
                  `${pack?.name[locale] ?? entry.packId} · ${ltr(`v${entry.version}`)}`
                ) : (
                  <Trans>The app's own art</Trans>
                )}
              </Txt>
              {entry && (
                <SmallButton
                  label={t`Reset`}
                  describes={t`Reset ${name}`}
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      await backend.admin.resetSpriteSlot(slot);
                      onChanged();
                    })
                  }
                />
              )}
            </View>
          );
        })}
      </View>
    </Card>
  );
}

function Pack({
  pack,
  data,
  onChanged,
}: {
  pack: AdminSpritePack;
  data: AdminSprites;
  onChanged: () => void;
}) {
  const backend = useBackend();
  const { t } = useLingui();
  const { locale } = useLocale();
  const when = useWhen();
  const toast = useToast();
  const slotName = useSlotName();
  const { busy, problem, run } = useChange();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const drawn = spriteSlots.filter((slot) => pack.slots[slot] !== undefined);
  const on = new Set(
    data.active
      .filter((entry) => entry.packId === pack.id && entry.version === pack.version)
      .map((entry) => entry.slot),
  );
  const count = on.size;
  const total = drawn.length;
  const animations = new Map(pack.animations.map((animation) => [animation.key, animation]));
  const name = pack.name[locale];
  const label = `${name} · ${ltr(`v${pack.version}`)}`;
  const size = bytes(pack.bytes);
  const uploaded = when(pack.uploadedAt);

  const activate = (slots: string[] | null) =>
    void run(async () => {
      await backend.admin.activateSprites(pack.id, pack.version, slots);
      toast(t`Turned on. Devices pick it up within a minute.`);
      onChanged();
    });

  return (
    <Card
      title={label}
      icon="film"
      actions={
        count > 0 ? (
          <Pill
            tone="good"
            label={<Plural value={count} one="On for # slot" other="On for # slots" />}
          />
        ) : (
          <Pill tone="neutral" label={<Trans>Off</Trans>} />
        )
      }
    >
      <Txt size="supporting">
        {ltr(pack.id)} · {pack.author} · {size} ·{" "}
        <Plural value={total} one="draws # slot" other="draws # slots" /> ·{" "}
        <Trans>uploaded {uploaded}</Trans>
      </Txt>
      {problem && <Problem>{problem}</Problem>}
      <View style={styles.actions}>
        <SmallButton
          label={open ? t`Hide preview` : t`Preview`}
          icon={open ? "chevronUp" : "play"}
          onPress={() => setOpen(!open)}
        />
        <SmallButton
          label={t`Turn on for all its slots`}
          icon="check"
          look="primary"
          disabled={busy || count === total}
          onPress={() => activate(null)}
        />
        <SmallButton
          label={t`Delete`}
          icon="trash"
          disabled={busy || count > 0}
          onPress={() => setDeleting(true)}
        />
      </View>
      {open && (
        <View style={styles.grid}>
          {drawn.map((slot) => {
            const animation = animations.get(pack.slots[slot] ?? "");
            if (!animation) return null;
            const slotLabel = slotName(slot);
            return (
              <View key={slot} style={styles.tile}>
                <SheetPlayer
                  // Looped here, so a one-off animation can be watched.
                  sheet={{
                    key: animation.atlas,
                    animation: { ...animation, playback: "loop" },
                    source: backend.media.source(animation.atlas),
                  }}
                  size={128}
                  play
                />
                <Txt weight="label" style={styles.centred}>
                  {slotLabel}
                </Txt>
                <Txt size="supporting" style={styles.centred}>
                  {ltr(animation.key)}
                </Txt>
                {on.has(slot) ? (
                  <Pill tone="good" label={<Trans>On</Trans>} />
                ) : (
                  <SmallButton
                    label={t`Use here`}
                    describes={t`Use for ${slotLabel}`}
                    disabled={busy}
                    onPress={() => activate([slot])}
                  />
                )}
              </View>
            );
          })}
        </View>
      )}
      {deleting && (
        <Confirm
          title={t`Delete this pack version?`}
          confirm={t`Delete`}
          onCancel={() => setDeleting(false)}
          onConfirm={async () => {
            await backend.admin.deleteSpritePack(pack.id, pack.version);
            onChanged();
          }}
        >
          <Txt>{label}</Txt>
        </Confirm>
      )}
    </Card>
  );
}

export default function SpritePacks() {
  const backend = useBackend();
  const { data, error, reload } = useLoad(() => backend.admin.sprites());
  if (!data) return error ? <Unreachable onRetry={reload} /> : <Loading />;

  const changed = () => {
    void reload();
    // This browser is a device too: show what was just chosen.
    void refreshSprites(backend, "parent");
  };

  return (
    <AdminShell
      section="sprites"
      title={<Trans>Sprite packs</Trans>}
      subtitle={<Trans>New animations for every device, without updating the app.</Trans>}
    >
      <Upload onUploaded={changed} />
      {data.packs.map((pack) => (
        <Pack key={packKey(pack)} pack={pack} data={data} onChanged={changed} />
      ))}
      {data.packs.length === 0 && (
        <Txt>
          <Trans>No packs yet. The app shows the art it came with.</Trans>
        </Txt>
      )}
      <Slots data={data} onChanged={changed} />
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.s },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.m },
  tile: {
    width: 168,
    alignItems: "center",
    gap: spacing.xs,
    padding: spacing.m,
    borderRadius: radii.card,
    backgroundColor: colors.surfaceCream,
    borderWidth: 1,
    borderColor: "#22182714",
  },
  centred: { textAlign: "center" },
  refused: {
    gap: spacing.xs,
    padding: spacing.m,
    borderRadius: radii.card,
    backgroundColor: "#C44C5526",
  },
});
