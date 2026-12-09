#!/usr/bin/env node
/**
 * Renders the Open Graph images (1200x630 PNG) for every page in both languages from an
 * HTML template, the way design-handoff/LittleLoop/store-art renders the Play art:
 * Chromium shapes the text (Arabic included) and sharp prepares the pictures.
 *
 *   node scripts/og.mjs          renders when anything it depends on changed, else does nothing
 *   node scripts/og.mjs --force  renders again
 *
 * The inputs (template, CSS, copy, captures, mascots, icon, badges, fonts) are hashed into
 * scripts/og/rendered.json, so `pnpm build` and a deploy skip Chromium until one changes.
 * Playwright comes from the store-art project (`npm ci` there), not from this package.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const site = resolve(here, "..");
const repository = resolve(site, "../..");
const assets = join(repository, "apps/client/assets");
const captures = join(repository, "design-handoff/LittleLoop/store-art/captures");
const lock = join(here, "og/rendered.json");
const outDir = join(site, "public/og");
const force = process.argv.includes("--force");

/** Headline and the two app screens (capture numbers) for each page. */
const pages = {
  home: {
    ar: "فيديوهات لطفلك من اختيارك",
    en: "Videos for kids, chosen by you",
    screens: ["02", "01"],
  },
  "lan-remote": {
    ar: "اربط تليفون الأهل بجهاز طفلك",
    en: "Pair a parent’s phone with your child’s",
    screens: ["04", "07"],
  },
  "self-hosting": {
    ar: "شغّل سيرفر LittleLoop بنفسك",
    en: "Run your own LittleLoop server",
    screens: ["05", "06"],
  },
  pricing: {
    ar: "ابدأ مجانًا. افتح كل حاجة بدفعة واحدة",
    en: "Start free. Unlock once.",
    screens: ["08", "01"],
  },
  roadmap: {
    ar: "إيه الجاي في LittleLoop",
    en: "What’s next for LittleLoop",
    screens: ["06", "03"],
  },
  changelog: {
    ar: "إيه الجديد في LittleLoop",
    en: "What’s new in LittleLoop",
    screens: ["04", "02"],
  },
  privacy: {
    ar: "مكتبة عيلتك تفضل معاكم",
    en: "Your library stays with your family",
    screens: ["03", "08"],
  },
};
const copy = {
  ar: { cta: "جرّبه مجانًا", ios: "قريبًا على آيفون وآيباد", dir: "rtl", lang: "ar-EG" },
  en: { cta: "Try it free", ios: "Coming soon to iPhone and iPad", dir: "ltr", lang: "en" },
};
/** The status bar is cut off every capture except the offline one (store-art/copy/*.json). */
const trimTop = (n) => (n === "03" ? 0 : 100);

const files = {
  template: join(here, "og.mjs"),
  css: join(here, "og/og.css"),
  icon: join(site, "src/assets/app-icon.png"),
  elephant: join(assets, "illustrations/mascot-elephant-happy.png"),
  chick: join(assets, "illustrations/mascot-chick-curious.png"),
  nunito: join(assets, "fonts/Nunito-ExtraBold.ttf"),
  nunitoSemi: join(assets, "fonts/Nunito-SemiBold.ttf"),
  baloo: join(assets, "fonts/BalooBhaijaan2-Bold.ttf"),
  rubik: join(assets, "fonts/Rubik-Medium.ttf"),
  badgeAr: join(here, "og/badges/google-play-ar.png"),
  badgeEn: join(here, "og/badges/google-play-en.png"),
};
const captureFiles = ["ar", "en"].flatMap((l) =>
  [...new Set(Object.values(pages).flatMap((p) => p.screens))].map((n) =>
    join(captures, l, `${n}.png`),
  ),
);

async function inputHash() {
  const hash = createHash("sha256");
  for (const file of [...Object.values(files), ...captureFiles]) hash.update(await readFile(file));
  hash.update(JSON.stringify({ pages, copy }));
  return hash.digest("hex");
}

const outputs = Object.keys(pages).flatMap((page) =>
  ["ar", "en"].map((l) => join(outDir, l, `${page}.png`)),
);
const digest = await inputHash();
const previous = existsSync(lock) ? JSON.parse(await readFile(lock, "utf8")).inputs : "";
if (!force && previous === digest && outputs.every(existsSync)) {
  console.log("og: images are up to date");
  process.exit(0);
}

let chromium;
try {
  const require = createRequire(
    join(repository, "design-handoff/LittleLoop/store-art/package.json"),
  );
  ({ chromium } = require("playwright"));
} catch {
  throw new Error(
    "og: the images are out of date and Playwright is missing. Run `npm ci` in design-handoff/LittleLoop/store-art, then `npx playwright install chromium --only-shell`.",
  );
}

const dataUrl = (mime, data) => `data:${mime};base64,${data.toString("base64")}`;
const font = async (family, file, weight) =>
  `@font-face { font-family: "${family}"; font-weight: ${weight}; src: url(${dataUrl("font/ttf", await readFile(file))}) format("truetype"); }`;
const escapeHtml = (v) =>
  v.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const css = await readFile(files.css, "utf8");
const fontCss = (
  await Promise.all([
    font("Nunito", files.nunito, 800),
    font("Nunito", files.nunitoSemi, 600),
    font("Baloo", files.baloo, 700),
    font("Rubik", files.rubik, "400 500"),
  ])
).join("\n");
const trimmed = async (file, width) =>
  dataUrl("image/png", await sharp(file).trim().resize({ width }).png().toBuffer());
const art = {
  icon: dataUrl("image/png", await sharp(files.icon).resize(192, 192).png().toBuffer()),
  elephant: await trimmed(files.elephant, 420),
  chick: await trimmed(files.chick, 260),
  badge: {
    ar: dataUrl("image/png", await readFile(files.badgeAr)),
    en: dataUrl("image/png", await readFile(files.badgeEn)),
  },
};
const screen = async (locale, n) => {
  const image = sharp(join(captures, locale, `${n}.png`));
  const { width, height } = await image.metadata();
  const top = trimTop(n);
  const png = await image
    .extract({ left: 0, top, width, height: height - top })
    .resize({ width: 520 })
    .png()
    .toBuffer();
  return dataUrl("image/png", png);
};

async function html(page, locale) {
  const c = copy[locale];
  const [back, front] = await Promise.all(pages[page].screens.map((n) => screen(locale, n)));
  return `<!doctype html>
<html lang="${c.lang}" dir="${c.dir}">
<head><meta charset="utf-8"><style>${fontCss}\n${css}</style></head>
<body>
  <i class="spark" style="width:34px;height:34px;inset-block-start:46px;inset-inline-end:430px"></i>
  <i class="spark dot" style="width:16px;height:16px;inset-block-start:560px;inset-inline-end:470px"></i>
  <i class="spark" style="width:24px;height:24px;inset-block-start:90px;inset-inline-end:44px"></i>
  <section class="copy">
    <div class="brand"><img alt="" src="${art.icon}"><span>LittleLoop</span></div>
    <h1>${escapeHtml(pages[page][locale])}</h1>
    <p class="cta">${escapeHtml(c.cta)}</p>
    <img class="badge" alt="" src="${art.badge[locale]}">
    <p class="ios">${escapeHtml(c.ios)}</p>
  </section>
  <section class="visual">
    <div class="phone back"><img alt="" src="${back}"></div>
    <div class="phone front"><img alt="" src="${front}"></div>
    <img class="elephant" alt="" src="${art.elephant}">
    <img class="chick" alt="" src="${art.chick}">
  </section>
</body></html>`;
}

const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
  });
  for (const page of Object.keys(pages)) {
    for (const locale of ["ar", "en"]) {
      const tab = await context.newPage();
      await tab.setContent(await html(page, locale), { waitUntil: "load" });
      await tab.evaluate(() => document.fonts.ready);
      const target = join(outDir, locale, `${page}.png`);
      await mkdir(dirname(target), { recursive: true });
      const png = await tab.screenshot({
        type: "png",
        clip: { x: 0, y: 0, width: 1200, height: 630 },
      });
      // 8-bit palette keeps each image small without visible banding at this size.
      await writeFile(
        target,
        await sharp(png).png({ palette: true, quality: 92, effort: 10 }).toBuffer(),
      );
      await tab.close();
      console.log(`og: ${locale}/${page}.png`);
    }
  }
} finally {
  await browser.close();
}
await writeFile(lock, `${JSON.stringify({ inputs: digest }, null, 2)}\n`);
