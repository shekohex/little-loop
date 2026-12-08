/** The server's own check of everything about sprite packs and motion. */
import { Schema } from "effect";
import { spriteLimits, spritePlaybacks, spriteRefusals } from "./sprites.ts";

const whole = (minimum: number, maximum: number) =>
  Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum, maximum }));
const within = (minimum: number, maximum: number) =>
  Schema.Number.check(Schema.isBetween({ minimum, maximum }));
const text = (max: number) => Schema.NonEmptyString.check(Schema.isMaxLength(max));

export const spriteIdPattern = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const SpriteVersion = whole(1, 1_000_000_000);

const animationFields = {
  cell: Schema.Struct({
    w: whole(1, spriteLimits.cellSide),
    h: whole(1, spriteLimits.cellSide),
  }),
  columns: whole(1, spriteLimits.frames),
  frames: whole(1, spriteLimits.frames),
  fps: whole(1, spriteLimits.fps),
  playback: Schema.Literals(spritePlaybacks),
  anchor: Schema.Struct({ x: within(0, 1), y: within(0, 1) }),
  still: whole(0, spriteLimits.frames - 1),
};

export const SpriteAnimationSchema = Schema.Struct(animationFields);

const PackName = Schema.Struct({ "ar-EG": text(80), en: text(80) });

/** A pack as the decoder describes it, once it has taken the zip apart. */
export const SpritePackInfo = Schema.Struct({
  id: Schema.String.check(Schema.isPattern(spriteIdPattern)),
  version: SpriteVersion,
  name: PackName,
  author: text(120),
  /** `atlas` is the number of one of the re-encoded atlases. */
  animations: Schema.Record(
    Schema.String,
    Schema.Struct({ ...animationFields, atlas: whole(0, spriteLimits.animations - 1) }),
  ),
  slots: Schema.Record(Schema.String, Schema.String),
});
export type SpritePackInfo = typeof SpritePackInfo.Type;

export const SpriteVerdict = Schema.Union([
  Schema.Struct({ ok: Schema.Literal(true), pack: SpritePackInfo }),
  Schema.Struct({
    ok: Schema.Literal(false),
    reason: Schema.Literals(spriteRefusals),
    detail: Schema.String,
  }),
]);
export type SpriteVerdict = typeof SpriteVerdict.Type;

export const AdminSpritePack = Schema.Struct({
  id: Schema.String,
  version: Schema.Number,
  name: PackName,
  author: Schema.String,
  bytes: Schema.Number,
  uploadedBy: Schema.String,
  uploadedAt: Schema.Number,
  animations: Schema.Array(
    Schema.Struct({
      key: Schema.String,
      ...animationFields,
      atlas: Schema.String,
      bytes: Schema.Number,
    }),
  ),
  /** Which slot each of this pack's animations is for. */
  slots: Schema.Record(Schema.String, Schema.String),
});
export type AdminSpritePack = typeof AdminSpritePack.Type;

export const AdminSprites = Schema.Struct({
  packs: Schema.Array(AdminSpritePack),
  /** The slots a pack is turned on for. The others show the app's own art. */
  active: Schema.Array(
    Schema.Struct({ slot: Schema.String, packId: Schema.String, version: Schema.Number }),
  ),
});
export type AdminSprites = typeof AdminSprites.Type;

export const MotionSettingsSchema = Schema.Struct({
  calm: Schema.Boolean,
  mascot: Schema.Boolean,
  celebrations: Schema.Boolean,
  haptics: Schema.Boolean,
  transitions: Schema.Boolean,
});
