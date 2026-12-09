/** Names for the server's states and reasons, said the way a parent would. */
import { useLingui } from "@lingui/react/macro";
import type {
  ContentLanguage,
  MediaFailure,
  NoRoom,
  TooManyUploads,
  VideoStatus,
} from "@littleloop/shared";
import type { LimitKind } from "../entitlement/limits.ts";

type LimitReason = `limit-${LimitKind}`;

export const useStatusName = () => {
  const { t } = useLingui();
  const names: Record<VideoStatus, string> = {
    uploading: t`Uploading`,
    processing: t`Processing`,
    draft: t`Draft`,
    published: t`Published`,
    hidden: t`Hidden`,
    failed: t`Failed`,
  };
  return (status: VideoStatus) => names[status];
};

export const useLanguageName = () => {
  const { t } = useLingui();
  const names: Record<ContentLanguage, string> = {
    "ar-EG": t`Egyptian Arabic`,
    en: t`English`,
    neutral: t`No language`,
  };
  return (language: ContentLanguage) => names[language];
};

/** Why a file was refused or could not be processed, and what to do. */
export const useFailureText = () => {
  const { t } = useLingui();
  const texts: Record<MediaFailure, string> = {
    "unsupported-format": t`This kind of file isn't supported. Choose an MP4, MOV or WebM video.`,
    damaged: t`The video file seems to be damaged. Try another copy of it.`,
    "no-video": t`This file has no picture in it. Choose a video.`,
    "too-large": t`This file is too large. The limit is 1 GB.`,
    "too-long": t`This video is too long. The limit is one hour.`,
    timeout: t`Preparing this video took too long. Try a shorter or smaller one.`,
    storage: t`The server couldn't store the file. Check its free space and try again.`,
    internal: t`Something went wrong while preparing this video. Try uploading it again.`,
  };
  return (failure: string | null | undefined) =>
    texts[(failure ?? "internal") as MediaFailure] ?? texts.internal;
};

/** Why the server has no room for more just now; `null` for any other refusal. */
export const useRoomText = () => {
  const { t } = useLingui();
  const texts: Record<NoRoom["reason"] | TooManyUploads["reason"] | LimitReason, string> = {
    "library-full": t`Your library is full. Delete some videos, or ask the server admin for more space.`,
    "disk-full": t`The server is nearly out of space. Ask whoever runs it to free some up.`,
    "disk-unknown": t`The server isn't ready for new videos yet. Try again in a minute.`,
    "uploads-busy": t`Too many videos are uploading. Wait for one to finish, or cancel it.`,
    "jobs-busy": t`The server is still working through your videos. Try again in a little while.`,
    "limit-videos": t`The free version holds 10 videos at a time. Delete one, or unlock everything.`,
    "limit-albums": t`The free version has one album of your own. Unlock everything to add more.`,
    "limit-children": t`The free version has one child profile. Unlock everything to add more.`,
    "limit-devices": t`The free version plays on one child device. Unlock everything to pair more.`,
  };
  return (reason: string | undefined): string | null =>
    (reason && texts[reason as keyof typeof texts]) || null;
};
