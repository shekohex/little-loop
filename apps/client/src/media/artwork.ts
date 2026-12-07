/**
 * Pictures looked up by name, so artwork added to the folders appears without a
 * code change. A file in `illustrations/` wins over one in `images/`.
 */
interface Bundle {
  (key: string): number;
  keys(): string[];
}

const bundle = (
  require as unknown as {
    context: (directory: string, recursive: boolean, filter: RegExp) => Bundle;
  }
).context("../../assets", true, /^\.\/(images|illustrations)\/[a-z0-9-]+\.png$/);

const files = new Map<string, string>();
// In this order, so an illustration replaces an image of the same name.
for (const folder of ["images", "illustrations"]) {
  for (const key of bundle.keys()) {
    const match = /^\.\/(images|illustrations)\/(.+)\.png$/.exec(key);
    if (match?.[1] === folder && match[2]) files.set(match[2], key);
  }
}

/** The picture of this name, or the fallback while it has not been drawn yet. */
export const art = (name: string, fallback = "awake-elephant"): number =>
  bundle(files.get(name) ?? files.get(fallback) ?? "./images/awake-elephant.png");

const suffix = "-collection";
const first = ["animals", "numbers", "songs"];

/** Every album artwork there is: each `<name>-collection.png`. */
export const albumArtworks = [...files.keys()]
  .filter((name) => name.endsWith(suffix))
  .map((name) => name.slice(0, -suffix.length))
  .sort((a, b) => {
    const rank = (name: string) => (first.includes(name) ? first.indexOf(name) : first.length);
    return rank(a) - rank(b) || a.localeCompare(b);
  });

export const albumArt = (artwork: string) => art(`${artwork}${suffix}`);
