/**
 * Sprite packs. A zip is never opened here: it goes to the media processor's
 * decoder, which has no network, and only what comes back re-encoded is kept.
 * The decoder's answer is checked again before any of it is believed.
 */
import {
  type AdminSprites,
  type SpriteManifest,
  type SpritePackInfo,
  type SpriteRefusal,
  type SpriteSlot,
  type SpriteSlotEntry,
  SpriteVerdict,
  spriteIdPattern,
  spriteLimits,
  spriteSlots,
} from "@littleloop/shared";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type { MediaBackend } from "../media/backend.ts";
import type { StoredAnimation, StoredPack, UploadOutcome } from "./repository.ts";

/** Jobs are keyed by household; sprite packs belong to none. */
export const spriteScope = "sprites";

export const spriteKeys = {
  atlas: (hash: string) => `sprites/atlas/${hash}.webp`,
  source: (uploadId: string) => `sprites/uploads/${uploadId}/source`,
  staged: (uploadId: string, atlas: number) => `sprites/uploads/${uploadId}/atlas-${atlas}.webp`,
  /** Everything an upload may have left. */
  upload: (uploadId: string) => [
    spriteKeys.source(uploadId),
    ...Array.from({ length: spriteLimits.animations }, (_, atlas) =>
      spriteKeys.staged(uploadId, atlas),
    ),
  ],
};

export const atlasHash = /^[0-9a-f]{64}$/;

/** How long the upload request waits for the processor. */
const patience = 120_000;

const isZip = (bytes: Uint8Array) =>
  bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;

const isWebp = (bytes: Uint8Array) => {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  return ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
};

const sha256 = (bytes: Uint8Array<ArrayBuffer>) =>
  Effect.promise(async () =>
    [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join(""),
  );

const refused = (reason: SpriteRefusal, detail: string): UploadOutcome => ({
  ok: false,
  reason,
  detail: detail.slice(0, 300),
});

/** What the shape of the answer cannot say: names that point at each other. */
const inconsistent = (pack: SpritePackInfo) => {
  const animations = Object.entries(pack.animations);
  if (animations.length === 0 || animations.length > spriteLimits.animations) {
    return "animation count";
  }
  for (const [key, animation] of animations) {
    if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(key)) return `animation name ${key}`;
    if (animation.still >= animation.frames) return `still frame of ${key}`;
  }
  const slots = Object.entries(pack.slots);
  if (slots.length === 0) return "no slots";
  for (const [slot, key] of slots) {
    if (!(spriteSlots as ReadonlyArray<string>).includes(slot)) return `slot ${slot}`;
    if (!Object.hasOwn(pack.animations, key)) return `slot ${slot} names ${key}`;
  }
  return null;
};

export const makeSprites = (backend: MediaBackend) => {
  const { bucket, jobs } = backend;

  const remove = (keys: string | string[]) => bucket.delete(keys).pipe(Effect.orDie);

  const bytesOf = Effect.fn("sprites.bytesOf")(function* (key: string) {
    const object = yield* bucket.get(key).pipe(Effect.orDie);
    const readable = object?.readable;
    if (!readable) return null;
    return yield* Effect.promise(
      async () => new Uint8Array(await new Response(readable).arrayBuffer()),
    );
  });

  /** The decoder's atlases, stored under their own hashes. */
  const keep = Effect.fn("sprites.keep")(function* (uploadId: string, pack: SpritePackInfo) {
    const stored = new Map<number, { hash: string; bytes: number }>();
    const animations: Record<string, StoredAnimation> = {};
    for (const [key, { atlas, ...animation }] of Object.entries(pack.animations)) {
      let kept = stored.get(atlas);
      if (!kept) {
        const bytes = yield* bytesOf(spriteKeys.staged(uploadId, atlas));
        if (!bytes || !isWebp(bytes) || bytes.byteLength > spriteLimits.packBytes) return null;
        kept = { hash: yield* sha256(bytes), bytes: bytes.byteLength };
        yield* bucket.put(spriteKeys.atlas(kept.hash), bytes).pipe(Effect.orDie);
        stored.set(atlas, kept);
      }
      animations[key] = { ...animation, atlas: kept.hash, bytes: kept.bytes };
    }
    const total = [...stored.values()].reduce((sum, entry) => sum + entry.bytes, 0);
    return { animations, bytes: total };
  });

  const judge = Effect.fn("sprites.judge")(function* (
    uploadId: string,
    actor: string,
    answer: unknown,
  ) {
    const verdict = Option.getOrNull(Schema.decodeUnknownOption(SpriteVerdict)(answer));
    if (!verdict) return refused("processor", "the decoder's answer made no sense");
    if (!verdict.ok) return refused(verdict.reason, verdict.detail);
    const { pack } = verdict;
    const wrong = inconsistent(pack);
    if (wrong) return refused("bad-manifest", wrong);
    const known = (yield* jobs.spritePacks()).some(
      (other) => other.id === pack.id && other.version === pack.version,
    );
    if (known) return refused("version-exists", `${pack.id}@${pack.version}`);
    const kept = yield* keep(uploadId, pack);
    if (!kept) return refused("processor", "an atlas did not arrive");
    const added = yield* jobs.addSpritePack({
      id: pack.id,
      version: pack.version,
      manifest: {
        name: pack.name,
        author: pack.author,
        animations: kept.animations,
        slots: pack.slots,
      },
      bytes: kept.bytes,
      uploadedBy: actor,
      uploadedAt: Date.now(),
    });
    if (!added) return refused("version-exists", `${pack.id}@${pack.version}`);
    return { ok: true, id: pack.id, version: pack.version } satisfies UploadOutcome;
  });

  /** The processor's last word on an upload. */
  const finish = Effect.fn("sprites.finish")(function* (uploadId: string, answer: unknown) {
    const upload = yield* jobs.spriteUpload(uploadId);
    if (!upload) return;
    const outcome = yield* judge(uploadId, upload.actor, answer);
    yield* jobs.decideSpriteUpload(uploadId, outcome);
  });

  const giveUp = (uploadId: string, detail: string) =>
    jobs.decideSpriteUpload(uploadId, refused("processor", detail));

  /** Takes a zip, waits for the processor and says what became of it. */
  const upload = Effect.fn("sprites.upload")(function* (
    bytes: Uint8Array<ArrayBuffer>,
    actor: string,
  ) {
    if (bytes.byteLength > spriteLimits.packBytes) {
      return refused("too-large", `${bytes.byteLength} bytes`);
    }
    if (!isZip(bytes)) return refused("not-a-zip", "");

    const id = crypto.randomUUID();
    const key = { householdId: spriteScope, videoId: id, kind: "sprites" } as const;
    yield* bucket.put(spriteKeys.source(id), bytes).pipe(Effect.orDie);
    yield* jobs.startSpriteUpload(id, actor);
    yield* jobs.add(key, bytes.byteLength, null);

    const until = Date.now() + patience;
    let outcome: UploadOutcome | null = null;
    while (!outcome && Date.now() < until) {
      yield* Effect.sleep("300 millis");
      outcome = (yield* jobs.spriteUpload(id))?.outcome ?? null;
    }

    yield* jobs.endSpriteUpload(id);
    yield* jobs.forgetVideo(spriteScope, id);
    yield* remove(spriteKeys.upload(id));
    return outcome ?? refused("processor", "no answer in time");
  });

  const report = Effect.fn("sprites.report")(function* () {
    const packs = yield* jobs.spritePacks();
    return {
      packs: packs.map(({ id, version, manifest, bytes, uploadedBy, uploadedAt }) => ({
        id,
        version,
        name: manifest.name,
        author: manifest.author,
        bytes,
        uploadedBy,
        uploadedAt,
        animations: Object.entries(manifest.animations).map(([key, animation]) => ({
          ...animation,
          key,
          atlas: `/api/sprites/atlas/${animation.atlas}.webp`,
        })),
        slots: manifest.slots,
      })),
      active: yield* jobs.activeSprites(),
    } satisfies AdminSprites;
  });

  /**
   * What clients draw. `base` is where the caller's credential reaches: a
   * child's browser sends its cookie only under `/api/child`.
   */
  const manifest = Effect.fn("sprites.manifest")(function* (base: string) {
    const packs = yield* jobs.spritePacks();
    const slots: Partial<Record<SpriteSlot, SpriteSlotEntry>> = {};
    for (const active of yield* jobs.activeSprites()) {
      const pack: StoredPack | undefined = packs.find(
        (entry) => entry.id === active.packId && entry.version === active.version,
      );
      const animation = pack?.manifest.animations[pack.manifest.slots[active.slot] ?? ""];
      if (!pack || !animation) continue;
      const { atlas, bytes, ...spec } = animation;
      slots[active.slot as SpriteSlot] = {
        pack: pack.id,
        version: pack.version,
        animation: spec,
        atlas: `${base}/atlas/${atlas}.webp`,
        bytes,
      };
    }
    const encoded = new TextEncoder().encode(JSON.stringify(slots));
    const revision = yield* sha256(encoded as Uint8Array<ArrayBuffer>);
    return { revision: revision.slice(0, 32), slots } satisfies SpriteManifest;
  });

  /** `slots: null` is every slot the pack draws. `null` back means no such pack. */
  const activate = Effect.fn("sprites.activate")(function* (
    packId: string,
    version: number,
    slots: ReadonlyArray<string> | null,
    actor: string,
  ) {
    if (!spriteIdPattern.test(packId)) return null;
    const pack = (yield* jobs.spritePacks()).find(
      (entry) => entry.id === packId && entry.version === version,
    );
    if (!pack) return null;
    const drawn = Object.keys(pack.manifest.slots);
    const wanted = slots ?? drawn;
    if (wanted.length === 0 || !wanted.every((slot) => drawn.includes(slot))) return null;
    yield* jobs.activateSprites(wanted, packId, version, actor);
    return wanted;
  });

  const destroy = Effect.fn("sprites.destroy")(function* (packId: string, version: number) {
    const gone = yield* jobs.removeSpritePack(packId, version);
    if (typeof gone === "string") return gone;
    if (gone.length > 0) yield* remove(gone.map(spriteKeys.atlas));
    return "removed" as const;
  });

  return { upload, finish, giveUp, report, manifest, activate, destroy };
};

export type Sprites = ReturnType<typeof makeSprites>;
