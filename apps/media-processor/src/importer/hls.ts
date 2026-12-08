/**
 * Just enough of HLS to fetch one rendition: the master playlist's variants and
 * the segments of a media playlist. Encrypted segments are DRM or close to it,
 * and refused.
 */
import { importError } from "./errors.ts";

const attributes = (line: string) =>
  Object.fromEntries(
    [...line.slice(line.indexOf(":") + 1).matchAll(/([A-Z0-9-]+)=("[^"]*"|[^,]*)/g)].map(
      ([, name, value]) => [name, (value ?? "").replace(/^"|"$/g, "")],
    ),
  );

const lines = (playlist: string) => playlist.split("\n").map((line) => line.trim());

/** The best H.264 variant no larger than `maxSide` on its shorter side. */
export const bestVariant = (master: string, base: string, maxSide: number) => {
  const all = lines(master);
  const variants = all.flatMap((line, index) => {
    if (!line.startsWith("#EXT-X-STREAM-INF")) return [];
    const about = attributes(line);
    const [width = 0, height = 0] = (about.RESOLUTION ?? "").split("x").map(Number);
    const uri = all.slice(index + 1).find((next) => next && !next.startsWith("#"));
    if (!uri || !about.CODECS?.includes("avc1") || Math.min(width, height) > maxSide) return [];
    return [{ uri, area: width * height, bandwidth: Number(about.BANDWIDTH), audio: about.AUDIO }];
  });
  const [best] = variants.sort((a, b) => b.area - a.area || b.bandwidth - a.bandwidth);
  if (!best) return null;
  const sounds = all
    .filter((line) => line.startsWith("#EXT-X-MEDIA") && line.includes("TYPE=AUDIO"))
    .map(attributes)
    .filter((about) => about["GROUP-ID"] === best.audio && about.URI);
  const sound = sounds.find((about) => about.DEFAULT === "YES") ?? sounds[0];
  return {
    video: new URL(best.uri, base).href,
    audio: sound?.URI ? new URL(sound.URI, base).href : null,
  };
};

/** The files to fetch, in order, to have the whole rendition. */
export const segments = (playlist: string, base: string) => {
  const all = lines(playlist);
  if (all.some((line) => line.startsWith("#EXT-X-KEY") && !line.includes("METHOD=NONE"))) {
    throw importError("provider", "encrypted segments");
  }
  if (!all.includes("#EXT-X-ENDLIST")) throw importError("unavailable", "a live stream");
  const start = all.find((line) => line.startsWith("#EXT-X-MAP"));
  const first = start ? attributes(start).URI : undefined;
  return [...(first ? [first] : []), ...all.filter((line) => line && !line.startsWith("#"))].map(
    (uri) => new URL(uri, base).href,
  );
};
