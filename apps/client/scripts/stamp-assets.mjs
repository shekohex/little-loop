/**
 * Writes `dist/_headers` after `expo export`.
 *
 * `no-transform` stops Cloudflare injecting its analytics script into our pages,
 * whatever the zone's settings say.
 *
 * Besides setting headers, the digest in its first line is what makes a
 * deploy notice a changed web app: Alchemy's workerd provider (preview 1e170df)
 * leaves asset contents out of the node image's hash, but includes `_headers`.
 */
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";

const dist = join(import.meta.dirname, "..", "dist");
const digest = createHash("sha256");
const entries = await readdir(dist, { recursive: true, withFileTypes: true });
const files = entries
  .filter((entry) => entry.isFile() && entry.name !== "_headers")
  .map((entry) => join(entry.parentPath, entry.name))
  .sort();
for (const file of files) {
  digest.update(relative(dist, file)).update(await readFile(file));
}

await writeFile(
  join(dist, "_headers"),
  `# web build ${digest.digest("hex")}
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
