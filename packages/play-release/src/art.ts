/**
 * Store art from the house art, so it never drifts from the app:
 *
 *   images/icon.png            512x512, from apps/client/assets/images/app-icon.png
 *   images/featureGraphic.png  1024x500: the logo on plum, with the mascots
 *
 * No text on the graphic: Play asks for little of it, and it would need one
 * version per language. Written under fastlane/metadata/android/<locale>/images/ for each
 * locale folder, since Play takes a graphic per language.
 */
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import sharp from "sharp";
import { metadataRoot, repoRoot, run } from "./play.ts";

const art = (name: string) => resolve(repoRoot, "apps/client/assets", name);
const plum = "#47203F";
const mint = "#A5F3D3";
const butter = "#FFE58A";
const lavender = "#E6D8F2";

export const featureGraphic = async (): Promise<Buffer> => {
  const width = 1024;
  const height = 500;
  const logo = await sharp(art("images/app-icon.png"))
    .resize(360, 360)
    .composite([
      {
        input: Buffer.from(
          `<svg width="360" height="360"><rect width="360" height="360" rx="72" fill="#fff"/></svg>`,
        ),
        blend: "dest-in",
      },
    ])
    .png()
    .toBuffer();
  const mascot = (name: string, size: number) =>
    sharp(art(`illustrations/${name}.png`))
      .resize(size, size)
      .png()
      .toBuffer();
  const [elephant, chick, owl] = await Promise.all([
    mascot("mascot-elephant-happy", 250),
    mascot("mascot-chick-happy", 190),
    mascot("avatar-owl", 170),
  ]);
  const backdrop = Buffer.from(
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${width}" height="${height}" fill="${plum}"/>
      <circle cx="120" cy="90" r="210" fill="${mint}" opacity="0.09"/>
      <circle cx="930" cy="440" r="240" fill="${butter}" opacity="0.09"/>
      <circle cx="520" cy="250" r="230" fill="${lavender}" opacity="0.06"/>
    </svg>`,
  );
  return sharp(backdrop)
    .composite([
      { input: logo, left: Math.round((width - 360) / 2), top: Math.round((height - 360) / 2) },
      { input: elephant, left: 70, top: 200 },
      { input: chick, left: 790, top: 70 },
      { input: owl, left: 810, top: 290 },
    ])
    .png()
    .toBuffer();
};

const main = async () => {
  const icon = await sharp(readFileSync(art("images/app-icon.png")))
    .resize(512, 512)
    .png()
    .toBuffer();
  const graphic = await featureGraphic();
  for (const locale of ["ar", "en-US"]) {
    const dir = resolve(metadataRoot, locale, "images");
    mkdirSync(dir, { recursive: true });
    await sharp(icon).toFile(resolve(dir, "icon.png"));
    await sharp(graphic).toFile(resolve(dir, "featureGraphic.png"));
  }
  const check = await sharp(resolve(metadataRoot, "ar/images/featureGraphic.png")).metadata();
  console.log(`icon.png 512x512, featureGraphic.png ${check.width}x${check.height}`);
};

await run(main);
