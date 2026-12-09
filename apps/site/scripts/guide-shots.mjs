#!/usr/bin/env node
/**
 * Refreshes the app screenshots the site ships (the guides and "How it works") from the
 * latest captures:
 *
 *   pnpm --filter site run guide-shots
 *
 * Each entry in `shots` names a source capture per language and an output under
 * `src/assets/`. The source is cropped (system bars off), scaled to 540 px wide and written
 * as WebP, so the copy that is committed stays small. Run it again after recapturing and
 * commit what changed.
 *
 * Where the sources live:
 *  - `design-handoff/LittleLoop/store-art/captures/{ar,en}/NN.png`: the store captures
 *    (committed, so "How it works" always refreshes);
 *  - `docs/screenshots/guides/{ar,en}/`: emulator captures for the guides. That folder is
 *    git-ignored, so it exists only on the machine that took them. A source that is missing
 *    leaves the committed image as it is (and says so); an image that was never made is an error.
 *
 * Capture the guide screens on an Android emulator with the store build installed
 * (README.md lists the screens and where each one is).
 */
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const site = resolve(here, "..");
const repository = resolve(site, "../..");
const store = join(repository, "design-handoff/LittleLoop/store-art/captures");
const local = join(repository, "docs/screenshots/guides");

/** [top, bottom] pixels to cut from a 1080x2400 capture: the status bar, and dead space. */
const bar = [100, 0];

const shots = [
  // "How it works" on the Home page: the store captures, in both languages.
  { out: "how/add", ar: `${store}/ar/04.png`, en: `${store}/en/04.png`, trim: bar },
  { out: "how/publish", ar: `${store}/ar/05.png`, en: `${store}/en/05.png`, trim: bar },
  { out: "how/watch", ar: `${store}/ar/02.png`, en: `${store}/en/02.png`, trim: bar },
  // Self-hosting guide: connecting the app to a server.
  {
    out: "guides/where-live",
    ar: `${local}/ar/00-welcome.png`,
    en: `${local}/en/00-where-videos-live.png`,
    trim: [100, 120],
  },
  {
    out: "guides/connect-server",
    ar: `${local}/ar/01-connect-server.png`,
    en: `${local}/en/01-connect-server.png`,
    trim: [100, 1000],
  },
  // LAN remote guide: the switch, the pairing QR and the paired phones.
  {
    out: "guides/parent-phone-on",
    ar: `${local}/ar/03-parent-phone-on.png`,
    en: `${local}/en/03-parent-phone-on.png`,
    trim: [100, 400],
  },
  {
    out: "guides/pairing-qr",
    ar: `${local}/ar/04-pairing-qr.png`,
    en: `${local}/en/04-pairing-qr.png`,
    trim: [100, 130],
  },
  { out: "guides/paired-phones", en: `${local}/en/05-paired-phones.png`, trim: [100, 250] },
];

let failed = false;
for (const shot of shots) {
  for (const lang of ["ar", "en"]) {
    const source = shot[lang];
    if (!source) continue;
    const target = join(site, "src/assets", `${shot.out}.${lang}.webp`);
    if (!existsSync(source)) {
      if (existsSync(target)) {
        console.log(`skip ${shot.out}.${lang}: no capture here, keeping the committed image`);
      } else {
        console.error(`MISSING ${shot.out}.${lang}: ${source} does not exist`);
        failed = true;
      }
      continue;
    }
    const image = sharp(source);
    const { width, height } = await image.metadata();
    const [top, bottom] = shot.trim;
    await mkdir(dirname(target), { recursive: true });
    await image
      .extract({ left: 0, top, width, height: height - top - bottom })
      .resize({ width: 540 })
      .webp({ quality: 82, effort: 6 })
      .toFile(target);
    console.log(`wrote ${shot.out}.${lang}.webp`);
  }
}
if (failed) process.exit(1);
