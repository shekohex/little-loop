import type { Album } from "@littleloop/shared";

/** Stand-in albums until the library holds real ones. */
export const albums: ReadonlyArray<Album> = [
  {
    key: "all-videos",
    artwork: "all-videos",
    labels: { "ar-EG": "كل الفيديوهات", en: "All Videos" },
  },
  { key: "animals", artwork: "animals", labels: { "ar-EG": "الحيوانات", en: "Animals" } },
  { key: "numbers", artwork: "numbers", labels: { "ar-EG": "الأرقام", en: "Numbers" } },
  { key: "songs", artwork: "songs", labels: { "ar-EG": "أغاني", en: "Songs" } },
];
