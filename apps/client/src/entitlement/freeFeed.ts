/**
 * What a child's device plays while the household is not unlocked (store build):
 * the starter collections and the parent's first album, and of the videos the
 * oldest ones the free tier holds. Chosen by age, so that adding something never
 * swaps out what the child already has.
 *
 * Everything the child can reach goes through here (`child/useChildFeed.ts`);
 * the child is never told that anything is left out.
 */
import type { ChildFeed, ChildVideo } from "@littleloop/shared";
import { freeLimits, starterAlbumKeys } from "./limits.ts";

/** Of album keys in the order the parent made them, the ones of their own that play. */
export const freeAlbums = (made: ReadonlyArray<string>) =>
  made.filter((key) => !starterAlbumKeys.includes(key)).slice(0, freeLimits.albums);

const choose = (whole: ChildFeed) => ({
  // The feed lists videos oldest first.
  videos: new Set(whole.allVideos.slice(0, freeLimits.videos).map((video) => video.id)),
  // A server that does not say lists only the albums with something in them.
  albums: new Set([
    ...starterAlbumKeys,
    ...freeAlbums(whole.albumKeys ?? whole.albums.map((album) => album.key)),
  ]),
});

/** `feed` (the household's, or one child's) cut to what may play. `whole` is the household's. */
export const limitFeed = (feed: ChildFeed, whole: ChildFeed, unlocked: boolean): ChildFeed => {
  if (unlocked) return feed;
  const chosen = choose(whole);
  const allowed = (video: ChildVideo) => chosen.videos.has(video.id);
  return {
    ...feed,
    allVideos: feed.allVideos.filter(allowed),
    albums: feed.albums
      .filter((album) => chosen.albums.has(album.key))
      .map((album) => ({ ...album, videos: album.videos.filter(allowed) }))
      .filter((album) => album.videos.length > 0),
  };
};

/** The household's videos that may not play here, so none of them is kept either. */
export const hiddenVideos = (whole: ChildFeed, unlocked: boolean): ReadonlySet<string> => {
  if (unlocked) return new Set();
  const { videos } = choose(whole);
  return new Set(whole.allVideos.flatMap((video) => (videos.has(video.id) ? [] : [video.id])));
};
