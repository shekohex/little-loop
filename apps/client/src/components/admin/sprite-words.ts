/** The dashboard's words for sprite slots and for why a pack was refused. */
import { useLingui } from "@lingui/react/macro";
import type { SpriteRefusal, SpriteSlot } from "@littleloop/shared/sprites";

export const useSlotName = () => {
  const { t } = useLingui();
  const names: Record<SpriteSlot, string> = {
    "mascot.idle": t`Mascot resting`,
    "mascot.wave": t`Mascot waving, when a video ends`,
    "timesup.sleep": t`Falling asleep, when time is up`,
    "celebrate.hop": t`Celebrating a new device`,
    "pin.wrong": t`Wrong PIN`,
    "pin.success": t`Right PIN`,
    "album.open": t`Opening an album`,
    "empty.state": t`Nothing here yet`,
    loading: t`Loading`,
    offline: t`No connection`,
    "error.generic": t`Something went wrong`,
    "pairing.waiting": t`Waiting to pair`,
    "parent.done": t`Grown-up's job done`,
    "confetti.burst": t`Confetti burst`,
  };
  return (slot: string) => names[slot as SpriteSlot] ?? slot;
};

export const useRefusal = () => {
  const { t } = useLingui();
  const reasons: Record<SpriteRefusal, string> = {
    "too-large": t`The zip is larger than 20 MB.`,
    "not-a-zip": t`That file isn't a readable zip.`,
    "too-many-files": t`The zip holds too many files.`,
    "expands-too-much": t`The files inside are far too large once unpacked.`,
    "unsafe-path": t`The zip has folders or unsafe file names. Put every file at its root.`,
    "unexpected-file": t`Only pack.json and WebP or PNG pictures may be inside.`,
    "missing-manifest": t`There is no pack.json in the zip.`,
    "bad-manifest": t`pack.json doesn't follow the pack format.`,
    "bad-image": t`One of the pictures isn't a readable WebP or PNG.`,
    "image-too-large": t`One of the pictures is larger than 4096 × 4096.`,
    "size-mismatch": t`A picture's size doesn't match its cells, columns and frames.`,
    "version-exists": t`This version of the pack is already here. Give it a higher version.`,
    processor: t`The media processor didn't finish checking it. Try again.`,
  };
  return (reason: string) =>
    reasons[reason as SpriteRefusal] ?? t`The pack couldn't be uploaded. Try again.`;
};
