/**
 * A very small UI driver over adb and uiautomator, for the screenshot script. It finds a
 * view by its text or accessibility label, taps its centre, and saves `screencap`s.
 * This is for capturing store images, not for testing.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

export interface Node {
  readonly text: string;
  readonly desc: string;
  readonly clickable: boolean;
  readonly x: number;
  readonly y: number;
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

const unescapeXml = (s: string) =>
  s
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replaceAll("&amp;", "&");

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

export class Device {
  readonly serial: string;

  constructor(serial: string) {
    this.serial = serial;
  }

  adb(...args: string[]): string {
    return execFileSync("adb", ["-s", this.serial, ...args], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
  }

  shell(command: string) {
    return this.adb("shell", command);
  }

  nodes(): Node[] {
    // uiautomator sometimes cannot get the idle state while the app animates: try again.
    for (let attempt = 1; ; attempt++) {
      try {
        const said = this.adb("shell", "uiautomator", "dump", "/sdcard/ui.xml");
        if (said.includes("dumped")) break;
        throw new Error(said.trim());
      } catch (error) {
        if (attempt >= 5) throw error;
        execFileSync("sleep", ["1"]);
      }
    }
    const xml = this.adb("exec-out", "cat", "/sdcard/ui.xml");
    const out: Node[] = [];
    for (const [tag] of xml.matchAll(/<node [^>]*>/g)) {
      const attr = (name: string) =>
        unescapeXml(new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1] ?? "");
      const b = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(attr("bounds"));
      if (!b) continue;
      const [left, top, right, bottom] = b.slice(1).map(Number) as [number, number, number, number];
      out.push({
        text: attr("text"),
        desc: attr("content-desc"),
        clickable: attr("clickable") === "true",
        left,
        top,
        right,
        bottom,
        x: Math.round((left + right) / 2),
        y: Math.round((top + bottom) / 2),
      });
    }
    return out;
  }

  /** Text or label equal to `what` (a string), or matching it (a RegExp). Last match wins when `last`. */
  find(what: string | RegExp, nodes = this.nodes()): Node | undefined {
    const hit = (value: string) =>
      value !== "" && (typeof what === "string" ? value === what : what.test(value));
    const matches = nodes.filter((n) => hit(n.text) || hit(n.desc));
    return matches.find((n) => n.clickable) ?? matches[0];
  }

  async waitFor(what: string | RegExp, seconds = 20): Promise<Node> {
    const until = Date.now() + seconds * 1000;
    for (;;) {
      const node = this.find(what);
      if (node) return node;
      if (Date.now() > until) {
        throw new Error(`Gave up waiting for ${String(what)} on ${this.serial}.`);
      }
      await sleep(700);
    }
  }

  tapAt(x: number, y: number) {
    this.shell(`input tap ${x} ${y}`);
  }

  async tap(what: string | RegExp, seconds = 20) {
    const node = await this.waitFor(what, seconds);
    this.tapAt(node.x, node.y);
    await sleep(900);
  }

  /** Scroll content up by one screen's worth (swipe from low to high). */
  swipeUp() {
    this.shell("input swipe 540 1700 540 700 350");
  }

  swipeDown() {
    this.shell("input swipe 540 700 540 1700 350");
  }

  async type(text: string) {
    this.shell(`input text ${JSON.stringify(text.replaceAll(" ", "%s"))}`);
    await sleep(500);
  }

  key(code: string) {
    this.shell(`input keyevent ${code}`);
  }

  async settle(ms = 1200) {
    await sleep(ms);
  }

  screenshot(path: string) {
    const png = execFileSync("adb", ["-s", this.serial, "exec-out", "screencap", "-p"], {
      maxBuffer: 64 * 1024 * 1024,
    });
    writeFileSync(path, png);
  }
}
