import { authClient } from "../auth/client.native";
import { serverOrigin } from "../auth/origin.native";

/** Native: image and video loaders have to be given the session cookie. */
export const privateSource = (path: string) => ({
  uri: `${serverOrigin}${path}`,
  headers: { cookie: authClient.getCookie() },
});

export const videoPath = (id: string) => `/api/media/${encodeURIComponent(id)}`;
export const thumbnailPath = (video: { id: string; thumbnailVersion: number }) =>
  `${videoPath(video.id)}/thumbnail?v=${video.thumbnailVersion}`;
