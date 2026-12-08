/** Web: the browser sends the session cookie with images and video by itself. */
export const privateSource = (path: string) => ({ uri: path });

/** Where a video's bytes and pictures are, for the household's parents. */
export const videoPath = (id: string) => `/api/media/${encodeURIComponent(id)}`;
/** The picture a site showed for a link, before anything is imported. */
export const previewPath = (importId: string) =>
  `/api/media/imports/${encodeURIComponent(importId)}`;
export const thumbnailPath = (video: { id: string; thumbnailVersion: number }) =>
  `${videoPath(video.id)}/thumbnail?v=${video.thumbnailVersion}`;
