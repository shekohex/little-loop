import * as Workerd from "@alchemy.run/workerd";
import { SqliteClient } from "@effect/sql-sqlite-do";
import type {
  AlbumInput,
  ChildProfile,
  ContentLanguage,
  MediaFailure,
  MotionSettings,
  VideoDetails,
} from "@littleloop/shared";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { SqlClient } from "effect/sql";
import * as Albums from "./albums.ts";
import * as Repository from "./repository.ts";
import * as Videos from "./videos.ts";

/** One household's library metadata. Addressed by household id. */
export class HouseholdLibrary extends Workerd.DurableObject<HouseholdLibrary>()(
  "HouseholdLibrary",
  Effect.gen(function* () {
    const state = yield* Workerd.DurableObjectState;
    const migrations = yield* Workerd.SqlMigrations("./migrations/library");

    return Effect.gen(function* () {
      yield* migrations.apply().pipe(Effect.orDie);
      const context = yield* Layer.build(SqliteClient.layer({ storage: state.raw.storage }));
      const run = <A, E>(effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
        effect.pipe(Effect.provide(context), Effect.orDie);

      return {
        household: (householdId: string) => run(Repository.household(householdId)),
        saveChild: (householdId: string, profile: ChildProfile | null) =>
          run(Repository.saveChild(householdId, profile)),
        children: () => run(Repository.children()),
        addChild: (householdId: string, profile: ChildProfile) =>
          run(Repository.addChild(householdId, profile)),
        updateChild: (id: string, profile: ChildProfile) =>
          run(Repository.updateChild(id, profile)),
        removeChild: (id: string) => run(Repository.removeChild(id)),
        audience: () => run(Repository.audience()),
        saveAudience: (key: string, childIds: ReadonlyArray<string>) =>
          run(Repository.saveAudience(key, childIds)),
        entitlement: (userId: string) => run(Repository.entitlement(userId)),
        saveEntitlement: (userId: string, unlocked: boolean) =>
          run(Repository.saveEntitlement(userId, unlocked)),
        motion: (householdId: string) => run(Repository.motion(householdId)),
        saveMotion: (householdId: string, settings: MotionSettings) =>
          run(Repository.saveMotion(householdId, settings)),

        videos: () => run(Videos.listVideos()),
        known: (fingerprints: ReadonlyArray<string>) => run(Videos.knownFingerprints(fingerprints)),
        video: (id: string) => run(Videos.findVideo(id)),
        createVideo: (input: Parameters<typeof Videos.createVideo>[0]) =>
          run(Videos.createVideo(input)),
        createImported: (input: Parameters<typeof Videos.createImported>[0]) =>
          run(Videos.createImported(input)),
        upload: (id: string) => run(Videos.findUpload(id)),
        recordPart: (id: string, partNumber: number, etag: string, size: number) =>
          run(Videos.recordPart(id, partNumber, etag, size)),
        startProcessing: (id: string) => run(Videos.startProcessing(id)),
        finishProcessing: (id: string, media: Videos.ProcessedMedia) =>
          run(Videos.finishProcessing(id, media)),
        failProcessing: (id: string, failure: MediaFailure) =>
          run(Videos.failProcessing(id, failure)),
        updateVideo: (id: string, details: VideoDetails) => run(Videos.updateVideo(id, details)),
        publishVideo: (id: string, keys: ReadonlyArray<string>, language: ContentLanguage) =>
          run(Videos.publishVideo(id, keys, language)),
        unpublishVideo: (id: string) => run(Videos.unpublishVideo(id)),
        hideVideo: (id: string) => run(Videos.hideVideo(id)),
        removeVideo: (id: string) => run(Videos.removeVideo(id)),
        overview: () => run(Videos.overview()),
        childFeed: (childId: string | null) => run(Videos.childFeed(childId)),
        playable: (id: string) => run(Videos.playable(id)),
        thumbnailGeneration: (id: string) => run(Videos.thumbnailGeneration(id)),
        setThumbnail: (id: string, generation: string | null, bytes: number, requestedAt: number) =>
          run(Videos.setThumbnail(id, generation, bytes, requestedAt)),
        clearThumbnail: (id: string) => run(Videos.clearThumbnail(id)),

        albums: () => run(Albums.listAlbums()),
        album: (key: string) => run(Albums.albumDetail(key)),
        createAlbum: (input: AlbumInput) => run(Albums.createAlbum(input)),
        updateAlbum: (key: string, input: AlbumInput) => run(Albums.updateAlbum(key, input)),
        deleteAlbum: (key: string) => run(Albums.deleteAlbum(key)),
        reorderAlbum: (key: string, videoIds: ReadonlyArray<string>) =>
          run(Albums.reorderAlbum(key, videoIds)),
        removeFromAlbum: (key: string, videoId: string) =>
          run(Albums.removeFromAlbum(key, videoId)),
      };
    });
  }),
) {}
