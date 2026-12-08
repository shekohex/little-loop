import { getCookie, storageAdapter } from "@better-auth/expo/client";
import * as SecureStore from "expo-secure-store";
import { serverOrigin } from "../auth/origin.native";
import { deviceToken } from "../device/credential.native";
import { localMedia } from "../downloads/index.native";

const session = storageAdapter(SecureStore);

/**
 * Native: image and video loaders have to be given the credential, and want it
 * at once. A downloaded copy is used instead of the server.
 */
export const privateSource = (path: string) => {
  const local = localMedia(path);
  if (local) return { uri: local };
  const token = deviceToken();
  const headers: Record<string, string> = path.startsWith("/api/child/")
    ? token
      ? { Authorization: `Bearer ${token}` }
      : {}
    : { cookie: getCookie(session.getItem("littleloop_cookie")) };
  return { uri: `${serverOrigin}${path}`, headers };
};

export const videoPath = (id: string) => `/api/media/${encodeURIComponent(id)}`;
/** The picture a site showed for a link, before anything is imported. */
export const previewPath = (importId: string) =>
  `/api/media/imports/${encodeURIComponent(importId)}`;
export const thumbnailPath = (video: { id: string; thumbnailVersion: number }) =>
  `${videoPath(video.id)}/thumbnail?v=${video.thumbnailVersion}`;
