import { useLingui } from "@lingui/react/macro";
import type { Import, ImportFailure, ImportSource } from "@littleloop/shared";

export const useSourceName = () => {
  const { t } = useLingui();
  return (source: ImportSource | null) => {
    switch (source) {
      case "youtube":
        return "YouTube";
      case "instagram":
        return "Instagram";
      case "facebook":
        return "Facebook";
      case "direct":
        return t`a web address`;
      default:
        return t`this site`;
    }
  };
};

/** What went wrong, as a short heading and what the parent can do about it. */
export const useImportFailure = () => {
  const { t } = useLingui();
  const sourceName = useSourceName();
  return (failure: ImportFailure | null, from: ImportSource | null) => {
    const source = sourceName(from);
    switch (failure) {
      case "unsupported-link":
        return {
          title: t`Link not supported`,
          detail: t`LittleLoop imports one video at a time from YouTube, Instagram or Facebook Reels. Check that the link opens a single video.`,
        };
      case "unsafe-link":
        return {
          title: t`Link not allowed`,
          detail: t`This isn't a safe public web address, so LittleLoop didn't open it.`,
        };
      case "unavailable":
        return {
          title: t`Video unavailable`,
          detail: t`This video can't be imported from ${source}. It may be private, removed or only shown to people who sign in.`,
        };
      case "private":
        return {
          title: t`This video is private`,
          detail: t`Only some people on ${source} can watch it, so LittleLoop can't fetch it. If it's yours, upload the file instead.`,
        };
      case "age-restricted":
        return {
          title: t`Age-restricted video`,
          detail: t`${source} only shows this one to grown-ups who sign in, so LittleLoop can't fetch it.`,
        };
      case "region-blocked":
        return {
          title: t`Not available here`,
          detail: t`${source} doesn't show this video where your server is.`,
        };
      case "no-video":
        return {
          title: t`No video there`,
          detail: t`That post has no video to import.`,
        };
      case "provider":
        return {
          title: t`Couldn't fetch this one`,
          detail: t`You can save it on your phone and upload it instead. ${source} may also let us have it later.`,
        };
      case "network":
        return {
          title: t`Connection problem`,
          detail: t`The server couldn't reach ${source}. Check its internet connection and try again.`,
        };
      case "timeout":
        return {
          title: t`It took too long`,
          detail: t`The import ran out of time. Try again.`,
        };
      case "too-large":
        return {
          title: t`Video is too large`,
          detail: t`Videos can be up to 1 GB.`,
        };
      case "too-long":
        return {
          title: t`Video is too long`,
          detail: t`Videos can be up to one hour.`,
        };
      case "format":
        return {
          title: t`This video can't be played`,
          detail: t`The file from ${source} isn't a video LittleLoop can prepare.`,
        };
      case "cancelled":
        return {
          title: t`Import stopped`,
          detail: t`The server administrator stopped this import.`,
        };
      case "storage":
        return {
          title: t`The server couldn't save it`,
          detail: t`Check the server's free space, then try again.`,
        };
      default:
        return {
          title: t`Something went wrong`,
          detail: t`The import didn't finish. Try again.`,
        };
    }
  };
};

/** Still being worked on, so worth asking about again. */
export const isMoving = (entry: Import) =>
  entry.state === "probing" ||
  entry.state === "queued" ||
  entry.state === "downloading" ||
  entry.state === "processing";

export const useStageName = () => {
  const { t } = useLingui();
  return (entry: Import) => {
    switch (entry.state) {
      case "probing":
        return t`Checking the link…`;
      case "ready":
        return t`Ready to import`;
      case "queued":
        return t`Waiting to start…`;
      case "downloading": {
        const percent = Math.round((entry.progress ?? 0) * 100);
        return entry.progress === null ? t`Downloading…` : t`Downloading… ${percent}%`;
      }
      case "processing":
        return t`Preparing the video…`;
      case "draft":
        return t`Saved as draft`;
      default:
        return t`Not imported`;
    }
  };
};
