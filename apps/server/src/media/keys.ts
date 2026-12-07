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
