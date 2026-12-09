/**
 * Captures the store screenshots from an Android emulator, in Egyptian Arabic and English,
 * into fastlane/metadata/android/<locale>/images/phoneScreenshots/.
 *
 *   node src/screenshots.ts                       both languages, all captures
 *   node src/screenshots.ts --locales en          one language
 *   node src/screenshots.ts --only 4,7,8          some captures (numbers from docs/store/listing.md)
 *   node src/screenshots.ts --apk path.apk        install this APK first (default: the store APK)
 *   node src/screenshots.ts --serial emulator-5554
 *   node src/screenshots.ts --evidence dir        also copy every capture, with the home screen, to dir
 *
 * The emulator should be started with `-no-audio`. Each language starts from `pm clear`, so
 * the app is as new, with fictional data only: a child called Mimi, a made-up PIN, and three
 * short clips drawn by ffmpeg (original, no third-party media). The labels the script taps
 * come from the app's own catalogs (packages/i18n/src/locales/*.po), so a rewording in the
 * app does not break the Arabic run. This drives the UI to take pictures; it checks nothing.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { Device, type Node } from "./adb.ts";
import { metadataRoot, parseFlags, repoRoot, run } from "./play.ts";

const appId = "me.shadykhalifa.littleloop";
const pin = "246802";

type Lang = "en" | "ar";
const langs: Record<Lang, { store: string; po: string; toggle: string }> = {
  en: { store: "en-US", po: "en", toggle: "English" },
  ar: { store: "ar", po: "ar-EG", toggle: "العربية" },
};

/** What each numbered capture is, from docs/store/listing.md. */
const captureNames: Record<number, string> = {
  1: "child album picker",
  2: "child player",
  3: "offline playback (airplane mode)",
  4: "add a video",
  5: "publish",
  6: "album editor",
  7: "viewing time",
  8: "parent unlock",
};

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

// --- the app's own words ---------------------------------------------------------------

const unquote = (s: string) => s.replace(/\\(["\\n])/g, (_, c: string) => (c === "n" ? "\n" : c));

/** msgid -> msgstr from a Lingui .po file (plain entries; placeholders stay as they are). */
const catalog = (po: string): Map<string, string> => {
  const text = readFileSync(resolve(repoRoot, `packages/i18n/src/locales/${po}.po`), "utf8");
  const map = new Map<string, string>();
  for (const entry of text.split(/\n\n+/)) {
    const lines = entry.split("\n").filter((l) => !l.startsWith("#"));
    let id = "";
    let str = "";
    let into: "id" | "str" | null = null;
    for (const line of lines) {
      if (line.startsWith("msgid ")) {
        into = "id";
        id = "";
      } else if (line.startsWith("msgstr ")) {
        into = "str";
        str = "";
      } else if (!line.startsWith('"')) continue;
      const piece = /"(.*)"\s*$/.exec(line)?.[1] ?? "";
      if (into === "id") id += unquote(piece);
      else if (into === "str") str += unquote(piece);
    }
    if (id) map.set(id, str || id);
  }
  return map;
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const arabicIndic = "٠١٢٣٤٥٦٧٨٩";
const ascii = (s: string) => s.replace(/[٠-٩]/g, (c) => String(arabicIndic.indexOf(c)));
/** A node that starts with `label` (cards read "Title, description"). */
const starts = (label: string) => new RegExp(`^[\\u2066\\u2068]*${escapeRe(label)}`);

// --- the run ---------------------------------------------------------------------------

const adbOut = (...args: string[]) => execFileSync("adb", args, { encoding: "utf8" });

const pickSerial = (wanted?: string) => {
  if (wanted) return wanted;
  const lines = adbOut("devices")
    .split("\n")
    .slice(1)
    .filter((l) => l.endsWith("device"));
  const emulator = lines.find((l) => l.startsWith("emulator-"));
  const serial = (emulator ?? lines[0])?.split("\t")[0];
  if (!serial) throw new Error("No emulator or device is connected. Start one with -no-audio.");
  return serial;
};

const value = (name: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 ? process.argv[at + 1] : undefined;
};

/** Three 40-second clips drawn with ffmpeg, pushed to the device's Movies folder (newest first in the picker). */
const demoClips = [
  { file: "ducks.mp4", from: "0xA5F3D3", to: "0x47203F", box: "0xFFE58A" },
  { file: "counting.mp4", from: "0xFFE58A", to: "0xC44C55", box: "0xA5F3D3" },
  { file: "lullaby.mp4", from: "0xE6D8F2", to: "0x221827", box: "0xFFE58A" },
];

const pushClips = (d: Device) => {
  const dir = resolve(tmpdir(), "littleloop-demo-clips");
  mkdirSync(dir, { recursive: true });
  for (const clip of demoClips) {
    const path = resolve(dir, clip.file);
    if (!existsSync(path)) {
      execFileSync(
        "ffmpeg",
        [
          "-y",
          "-loglevel",
          "error",
          "-f",
          "lavfi",
          "-i",
          `gradients=s=720x1280:c0=${clip.from}:c1=${clip.to}:speed=0.03:d=40:r=30`,
          "-f",
          "lavfi",
          "-i",
          "anullsrc=r=44100:cl=stereo",
          "-f",
          "lavfi",
          "-i",
          `color=c=${clip.box}:s=200x200:r=30`,
          "-filter_complex",
          "[0:v][2:v]overlay=x='(W-w)*abs(sin(t*0.9))':y='(H-h)*abs(cos(t*0.6))',format=yuv420p[v]",
          "-map",
          "[v]",
          "-map",
          "1:a",
          "-t",
          "40",
          "-c:v",
          "libx264",
          "-c:a",
          "aac",
          "-shortest",
          path,
        ],
        { stdio: "inherit" },
      );
    }
    d.adb("push", path, `/sdcard/Movies/${clip.file}`);
    d.shell(
      `am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Movies/${clip.file} >/dev/null`,
    );
  }
};

export class Capture {
  readonly d: Device;
  readonly lang: Lang;
  readonly say: Map<string, string>;
  readonly outDir: string;
  readonly evidence: string | undefined;
  readonly done: string[] = [];

  constructor(d: Device, lang: Lang, outDir: string, evidence: string | undefined) {
    this.d = d;
    this.lang = lang;
    this.say = catalog(langs[lang].po);
    this.outDir = outDir;
    this.evidence = evidence;
  }

  /** The app's text for an English msgid, in this run's language. */
  t(id: string): string {
    const text = this.say.get(id);
    if (!text) throw new Error(`"${id}" is not in the ${langs[this.lang].po} catalog.`);
    return text;
  }

  async tap(id: string) {
    await this.d.tap(starts(this.t(id)));
  }

  hideKeyboard() {
    if (/mInputShown=true/.test(this.d.shell("dumpsys input_method"))) this.d.key("4");
  }

  /** The keypad stays put between taps, so it is read once. */
  async digits(code: string) {
    await this.d.waitFor(/^[0-9٠-٩]$/, 15);
    const pad = this.d.nodes();
    for (const digit of code) {
      const arabic = arabicIndic[Number(digit)];
      const key = this.d.find(new RegExp(`^(${digit}|${arabic})$`), pad);
      if (!key) throw new Error(`No ${digit} key on the PIN pad.`);
      this.d.tapAt(key.x, key.y);
      await sleep(250);
    }
    await this.d.settle(500);
  }

  /** "A question for grown-ups": 19 × 8 = ?  Solve it and carry on. */
  async grownUpQuestion() {
    const sum = await this.d.waitFor(/\d+\s*[×x]\s*\d+/, 15);
    const [, a, b] = /(\d+)\s*[×x]\s*(\d+)/.exec(ascii(sum.text)) ?? [];
    await this.tap("Your answer");
    await this.d.type(String(Number(a) * Number(b)));
    this.hideKeyboard();
    await this.tap("Continue");
  }

  async enterPin() {
    await this.d.waitFor(this.t("Parent unlock"), 15);
    await this.digits(pin);
    await this.d.settle(2500);
  }

  start(clear: boolean) {
    this.d.shell(`am force-stop ${appId}`);
    if (clear) this.d.shell(`pm clear ${appId}`);
    this.d.shell(`am start -n ${appId}/.MainActivity`);
  }

  async onboard() {
    this.start(true);
    await this.d.waitFor(/LittleLoop/, 30);
    // The language toggle is at the bottom of the welcome screen.
    await this.d.settle(1500);
    for (let i = 0; i < 4 && !this.d.find(langs[this.lang].toggle); i++) {
      this.d.swipeUp();
      await this.d.settle(600);
    }
    await this.d.tap(langs[this.lang].toggle);
    await this.d.settle(1200);
    for (let i = 0; i < 3; i++) this.d.swipeDown();
    await this.d.settle(800);
    await this.tap("Keep everything on this device");
    await this.grownUpQuestion();
    await this.tap("Create household");
    await this.tap("Child name (optional)");
    await this.d.type("Mimi");
    this.hideKeyboard();
    await this.tap("Elephant");
    await this.tap("Continue");
    await this.grownUpQuestion();
    await this.digits(pin);
    await this.tap("Continue");
    await this.digits(pin);
    await this.tap("Continue");
    await this.d.waitFor(this.t("Add a video"), 30);
    await this.d.settle(1500);
  }

  /** The first clickable node strictly between two nodes of a screen (an album chip, say). */
  between(from: RegExp, to: RegExp): Node | undefined {
    const nodes = this.d.nodes();
    const a = nodes.findIndex((n) => from.test(n.desc) || from.test(n.text));
    const b = nodes.findIndex((n) => to.test(n.desc) || to.test(n.text));
    return nodes.slice(a + 1, b < 0 ? undefined : b).find((n) => n.clickable);
  }

  /** The emulator is slow when the machine is busy: if Android says the app is not responding, wait. */
  async noAnr() {
    for (let i = 0; i < 6; i++) {
      const wait = this.d.find(/^Wait$/);
      if (!wait || !this.d.find(/isn't responding/)) return;
      this.d.tapAt(wait.x, wait.y);
      await this.d.settle(3000);
    }
  }

  async clearField(label: string) {
    await this.d.tap(starts(label));
    this.d.key("123"); // move to the end
    for (let i = 0; i < 40; i++) this.d.key("67");
  }

  /** Adds one demo clip as a published video in the first album; returns the album's name. */
  /**
   * Hands the app a video the way another app's share sheet does. The emulator's photo picker
   * closes without giving the app the file, so the capture goes through the share route instead:
   * the same screen opens, with the file chosen.
   */
  share(fileName: string) {
    const rows = this.d.shell(
      "content query --uri content://media/external/video/media --projection _id:_display_name",
    );
    const id = new RegExp(`_id=(\\d+), _display_name=${escapeRe(fileName)}\\b`).exec(rows)?.[1];
    if (!id) throw new Error(`${fileName} is not in the emulator's media library.`);
    const uri = `content://media/external/video/media/${id}`;
    this.d.shell(
      `am start -a android.intent.action.SEND -t video/mp4 --eu android.intent.extra.STREAM ${uri} -d ${uri} --grant-read-uri-permission -n ${appId}/.MainActivity`,
    );
  }

  async addClip(fileName: string, title: string, onPublish?: () => void): Promise<string> {
    this.share(fileName);
    // "Save as draft" is on screen all along, so it proves nothing: the size line (e.g. "2.0 MB")
    // appears once the app has the file and has looked at it, and only then is the button enabled.
    await this.d.waitFor(/\d(\.\d)? ?(KB|MB)/, 60);
    await this.d.settle(1500);
    await this.noAnr();
    // `input text` under load now and then drops or doubles a key: check what the field says.
    for (let attempt = 1; ; attempt++) {
      await this.clearField(this.t("Video name"));
      for (let at = 0; at < title.length; at += 4) {
        await this.d.type(title.slice(at, at + 4));
        await this.noAnr();
      }
      const typed = this.d
        .nodes()
        .find((x) => x.desc === this.t("Video name") && x.clickable)?.text;
      if (typed === title) break;
      if (attempt >= 3) throw new Error(`The video name field says "${typed}", not "${title}".`);
    }
    this.hideKeyboard();
    await this.d.settle(1200); // the layout moves when the keyboard goes
    const album = this.between(
      new RegExp(`^${escapeRe(this.t("Albums"))}$`),
      starts(this.t("Video language")),
    );
    if (!album) throw new Error("No album to choose on the Add a video screen.");
    this.d.tapAt(album.x, album.y);
    await this.d.settle(1000);
    await this.tap("Save as draft");
    await this.tap("Review and publish");
    await this.d.waitFor(starts(this.t("Publish video")), 5).catch(() => undefined);
    await this.d.settle(1500);
    onPublish?.();
    for (let i = 0; i < 4 && !this.d.find(starts(this.t("Publish video"))); i++) {
      this.d.swipeUp();
      await this.d.settle(500);
    }
    await this.tap("Publish video");
    await this.tap("Back to library");
    return album.desc;
  }

  shot(key: string, folder: "store" | "extra", file: string) {
    // Extras (the home screen) are evidence, not store images: they never land in the metadata.
    const target =
      folder === "store"
        ? resolve(this.outDir, file)
        : resolve(tmpdir(), `littleloop-${this.lang}-${file}`);
    mkdirSync(resolve(target, ".."), { recursive: true });
    this.d.screenshot(target);
    if (this.evidence) {
      mkdirSync(this.evidence, { recursive: true });
      copyFileSync(
        target,
        resolve(
          this.evidence,
          `${this.lang}-${folder === "store" ? "" : "extra-"}${file.split("/").pop()}`,
        ),
      );
    }
    this.done.push(key);
    console.log(`  ${this.lang}: ${key} -> ${target.replace(`${repoRoot}/`, "")}`);
  }
}

const visible = (nodes: Node[]) =>
  nodes
    .flatMap((n) => [n.text, n.desc])
    .filter(Boolean)
    .slice(0, 25)
    .join(" | ");

const main = async () => {
  const flags = parseFlags(process.argv.slice(2));
  const d = new Device(pickSerial(value("serial")));
  const wantLangs = (value("locales") ?? "en,ar").split(",") as Lang[];
  const only = value("only")?.split(",").map(Number);
  const wants = (n: number) => !only || only.includes(n);
  const evidence = value("evidence");
  void flags;

  const apk = value("apk") ?? resolve(repoRoot, "apps/client/dist-android/store");
  const apkFile = apk.endsWith(".apk")
    ? apk
    : execFileSync("sh", ["-c", `ls -t '${apk}'/littleloop-store-*.apk | head -1`], {
        encoding: "utf8",
      }).trim();
  if (!apkFile)
    throw new Error("No store APK to install. Build one: scripts/build-android.sh store apk");
  console.log(`Installing ${apkFile.replace(`${repoRoot}/`, "")} on ${d.serial}`);
  d.adb("install", "-r", apkFile);

  // No animation, so uiautomator can read the screen, and no sound from the emulator.
  const scales = [
    "animator_duration_scale",
    "transition_animation_scale",
    "window_animation_scale",
  ];
  const previous = scales.map((k) => d.shell(`settings get global ${k}`).trim());
  for (const k of scales) d.shell(`settings put global ${k} 0`);
  d.shell(
    "media volume --stream 3 --set 0 2>/dev/null; cmd media_session volume --stream 3 --set 0 2>/dev/null",
  );
  pushClips(d);

  const failures: string[] = [];
  try {
    for (const lang of wantLangs) {
      console.log(`\n== ${lang} ==`);
      const outDir = resolve(metadataRoot, langs[lang].store, "images/phoneScreenshots");
      if (!only) rmSync(outDir, { recursive: true, force: true });
      const c = new Capture(d, lang, outDir, evidence);
      const step = async (n: number, fn: () => Promise<void>) => {
        if (!wants(n)) return;
        try {
          await fn();
        } catch (error) {
          failures.push(
            `${lang} #${n} (${captureNames[n]}): ${(error as Error).message}\n    on screen: ${visible(d.nodes())}`,
          );
        }
      };

      await c.onboard();
      c.shot("home", "extra", "home.png");

      // 8. Parent unlock, before any digit.
      await step(8, async () => {
        c.start(false);
        await d.waitFor(c.t("Parent unlock"), 20);
        await d.settle(800);
        c.shot("8", "store", "08-parent-unlock.png");
      });
      await c.enterPin().catch(() => undefined);

      // 4. Add a video: the photo and file choices. 5. Publish settings, on the first clip.
      let album = "";
      const needsMedia = [1, 2, 3, 5, 6].some(wants);
      await step(4, async () => {
        await c.tap("Add a video");
        await d.waitFor(c.t("From photos"), 15);
        c.shot("4", "store", "04-add-video.png");
      });
      if (needsMedia) {
        const titles = ["Sleepy lullaby", "Counting to ten", "Ducks at the pond"];
        const clipFiles = ["lullaby.mp4", "counting.mp4", "ducks.mp4"];
        for (const [i, title] of titles.entries()) {
          try {
            if (i > 0 || !wants(4)) {
              await c.tap("Home");
              await c.tap("Add a video");
            }
            album = await c.addClip(clipFiles[i] as string, title, () => {
              if (i === 0 && wants(5)) c.shot("5", "store", "05-publish.png");
            });
          } catch (error) {
            d.screenshot(resolve(tmpdir(), `littleloop-failure-${lang}-clip${i + 1}.png`));
            failures.push(
              `${lang} adding clip ${i + 1} (screen: ${resolve(tmpdir(), `littleloop-failure-${lang}-clip${i + 1}.png`)}): ${(error as Error).message}\n    on screen: ${visible(d.nodes())}`,
            );
            break;
          }
        }
      } else {
        d.key("4");
      }

      // 6. The album editor with a short ordered list.
      await step(6, async () => {
        await c.tap("Albums");
        await d.tap(starts(album));
        await d.waitFor(c.t("Arrange album"), 15);
        await d.settle(800);
        c.shot("6", "store", "06-album-editor.png");
        d.key("4");
        await d.settle(500);
      });

      // 7. Viewing time: the session lengths.
      await step(7, async () => {
        await c.tap("Settings");
        await c.tap("Session limit");
        await d.waitFor(/30/, 15);
        await d.settle(600);
        c.shot("7", "store", "07-viewing-time.png");
        d.key("4");
        await d.settle(800);
      });

      // 1-3. Child mode: the album picker, the player, and the player offline.
      if ([1, 2, 3].some(wants)) {
        try {
          await c.tap("Home");
          await c.tap("Enter child mode");
          await d.waitFor(starts(c.t("All Videos")), 20);
          await d.settle(1000);
          if (wants(1)) c.shot("1", "store", "01-child-albums.png");
          await d.tap(starts(album));
          // No UI dump from here on: uiautomator keeps failing to find an idle screen while a video
          // plays, each retry costs seconds, and the 40 s clip would be over before the capture.
          await d.settle(4000);
          if (wants(2)) c.shot("2", "store", "02-child-player.png");
          if (wants(3)) {
            d.shell("cmd connectivity airplane-mode enable");
            await d.settle(2500);
            c.shot("3", "store", "03-offline.png");
            d.shell("cmd connectivity airplane-mode disable");
          }
        } catch (error) {
          d.shell("cmd connectivity airplane-mode disable");
          failures.push(
            `${lang} child mode (#1-3): ${(error as Error).message}\n    on screen: ${visible(d.nodes())}`,
          );
        }
      }

      void sleep;
    }
  } finally {
    for (const [i, k] of scales.entries()) {
      d.shell(`settings put global ${k} ${previous[i] === "null" ? "1.0" : previous[i]}`);
    }
  }

  if (failures.length > 0) {
    console.error(`\nNot captured:\n${failures.join("\n")}`);
    process.exit(1);
  }
};

if (process.argv[1]?.endsWith("screenshots.ts")) await run(main);
