/**
 * Where a video's bytes are. Every key is built from ids, so deleting a video
 * can never miss one, and a repeated job overwrites instead of piling up.
 */
export const mediaKeys = (householdId: string, videoId: string) => {
  const base = `${householdId}/videos/${videoId}`;
  const keys = {
    /** The file as uploaded, until it has been processed. */
    source: `${base}/source`,
    video: `${base}/video.mp4`,
    thumbnail: `${base}/thumbnail.jpg`,
    customThumbnail: `${base}/custom-thumbnail.jpg`,
    /** A picture on its way to becoming the custom thumbnail. */
    image: `${base}/image-upload`,
  };
  return { ...keys, all: Object.values(keys) };
};

/**
 * Where an import's bytes wait. Nothing here is served as a video: the result is
 * copied to the video's own keys only after processing succeeded.
 */
export const stagingKeys = (householdId: string, importId: string) => {
  const base = `${householdId}/imports/${importId}`;
  const work = {
    /** The file as downloaded. */
    source: `${base}/source`,
    video: `${base}/video.mp4`,
    thumbnail: `${base}/thumbnail.jpg`,
  };
  /** The site's picture, re-encoded, for the parent to recognise the link by. */
  const preview = `${base}/preview.jpg`;
  return { ...work, preview, work: Object.values(work), all: [...Object.values(work), preview] };
};
