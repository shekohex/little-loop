/**
 * Finishes the web build after `expo export`: the installable app's manifests
 * and offline screen, and `dist/_headers`.
 *
 * `no-transform` stops Cloudflare injecting its analytics script into our pages,
 * whatever the zone's settings say.
 *
 * Besides setting headers, the digest in the first line of `_headers` is what
 * makes a deploy notice a changed web app: Alchemy's workerd provider (preview
 * 1e170df) leaves asset contents out of the node image's hash, but includes
 * `_headers`.
 */
import { createHash } from "node:crypto";
import { copyFile, readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { colors } from "@littleloop/ui-tokens";

const root = join(import.meta.dirname, "..");
const dist = join(root, "dist");

// One manifest per interface language: the app points at the one it is using
// (`src/locale/direction.ts`), which is what "Add to Home Screen" then reads.
const manifest = (lang, dir, description) => ({
  id: "/",
  name: "LittleLoop",
  short_name: "LittleLoop",
  description,
  lang,
  dir,
  start_url: "/",
  scope: "/",
  display: "standalone",
  orientation: "any",
  categories: ["education", "kids"],
  background_color: colors.surfaceCream,
  theme_color: colors.surfaceCream,
  icons: [
    { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
});
const manifests = {
  "manifest.json": manifest("ar-EG", "rtl", "فيديوهات قصيرة تعليمية خاصة، من اختيار الأهل."),
  "manifest.en.json": manifest("en", "ltr", "Private, parent-curated short videos for your child."),
};
for (const [name, body] of Object.entries(manifests)) {
  await writeFile(join(dist, name), `${JSON.stringify(body, null, 2)}\n`);
}

await copyFile(join(root, "assets/illustrations/offline.png"), join(dist, "offline.png"));

const files = async () =>
  (await readdir(dist, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile() && !["_headers", "sw.js"].includes(entry.name))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
const worker = await readFile(join(root, "scripts/service-worker.js"), "utf8");
const digest = createHash("sha256").update(worker);
for (const file of await files()) {
  digest.update(relative(dist, file)).update(await readFile(file));
}
const build = digest.digest("hex");

await writeFile(join(dist, "sw.js"), worker.replace("__BUILD__", build.slice(0, 16)));
await writeFile(
  join(dist, "_headers"),
  `# web build ${build}
/*
  Cache-Control: public, max-age=0, must-revalidate, no-transform
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
/_expo/static/*
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable
`,
);
