/**
 * Progressive mascot animation. First paint is the static WebP in the page. After the
 * `load` event, and only when the visitor has not asked for less motion or less data,
 * this fetches the LittleLoop Classic sprite atlases (public/sprites/classic-v1, the
 * same WebP atlases the app uses) and lays them over the static image.
 *
 * - An atlas plays while its mascot is in view and pauses when it leaves.
 * - Hover, focus or a tap plays a short one-shot action (wave, hop), then goes back to idle.
 * - The sprite sits in the same absolutely sized box as the static image, so nothing moves.
 * - No third parties, no audio, nothing inline: this file is the whole script.
 */

interface Atlas {
  cols: number;
  rows: number;
  frames: number;
  fps: number;
  /** "loop" repeats; "hold" plays once and stays on the last frame; "once" plays once. */
  mode: "loop" | "hold" | "once";
}

/** The atlas grid and timing from the pack's pack.json. */
const atlases: Record<string, Atlas> = {
  "elephant-idle-blink": { cols: 4, rows: 4, frames: 16, fps: 8, mode: "loop" },
  "elephant-wave": { cols: 4, rows: 2, frames: 8, fps: 8, mode: "once" },
  "elephant-yawn-sleep": { cols: 4, rows: 3, frames: 12, fps: 8, mode: "hold" },
  "chick-bob": { cols: 4, rows: 2, frames: 8, fps: 8, mode: "loop" },
  "chick-hop-celebrate": { cols: 4, rows: 2, frames: 8, fps: 10, mode: "once" },
};
const base = "/sprites/classic-v1/";

const loaded = new Map<string, Promise<boolean>>();
let queue: Promise<unknown> = Promise.resolve();
/**
 * Fetches and decodes an atlas once. Atlases go through a queue, one at a time with a short
 * pause between them, so decoding a 2048 px sheet never lands in the same moment as another.
 * Resolves false when it cannot load.
 */
function fetchAtlas(name: string): Promise<boolean> {
  let pending = loaded.get(name);
  if (!pending) {
    pending = new Promise<boolean>((resolve) => {
      queue = queue
        .then(async () => {
          const image = new Image();
          image.decoding = "async";
          image.src = `${base}${name}.webp`;
          try {
            await image.decode();
            resolve(true);
          } catch {
            resolve(false);
          }
          await new Promise((done) => setTimeout(done, 120));
        })
        .catch(() => resolve(false));
    });
    loaded.set(name, pending);
  }
  return pending;
}

class Mascot {
  private readonly sprite: HTMLElement;
  private readonly idle: string;
  private readonly action: string | undefined;
  private current = "";
  private frame = 0;
  private lastTick = 0;
  private visible = false;
  private raf = 0;
  private finished = false;
  private busy = false;
  private live = false;

  constructor(private readonly root: HTMLElement) {
    this.sprite = root.querySelector<HTMLElement>(".sprite") as HTMLElement;
    this.idle = root.dataset.idle ?? "";
    this.action = root.dataset.action;
  }

  /** Called when the mascot is close to the viewport for the first time. */
  async start(): Promise<void> {
    if (!(await fetchAtlas(this.idle))) return;
    this.show(this.idle);
    this.live = true;
    this.root.classList.add("is-live");
    this.makeInteractive();
    // The action's atlas comes next, so the first hover is instant.
    if (this.action && this.action !== this.idle) void fetchAtlas(this.action);
    this.resume();
  }

  stop(): void {
    this.live = false;
    this.pause();
    this.root.classList.remove("is-live");
    this.root.removeAttribute("role");
    this.root.removeAttribute("tabindex");
    this.root.removeAttribute("aria-label");
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    if (visible) this.resume();
    else this.pause();
  }

  private makeInteractive(): void {
    const label = this.root.dataset.label;
    if (!this.action || !label) return;
    this.root.setAttribute("role", "button");
    this.root.setAttribute("tabindex", "0");
    this.root.setAttribute("aria-label", label);
    const trigger = () => void this.react();
    this.root.addEventListener("pointerenter", trigger);
    this.root.addEventListener("focus", trigger);
    this.root.addEventListener("click", trigger);
    this.root.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        trigger();
      }
    });
  }

  /** Plays the one-shot action, then returns to idle. */
  private async react(): Promise<void> {
    if (!this.live || !this.action || this.busy) return;
    if (this.action === this.idle && !this.finished) return;
    if (!(await fetchAtlas(this.action))) return;
    this.busy = true;
    this.show(this.action);
    this.resume();
  }

  private show(name: string): void {
    const atlas = atlases[name];
    if (!atlas) return;
    this.current = name;
    this.frame = 0;
    this.finished = false;
    this.sprite.style.backgroundImage = `url(${base}${name}.webp)`;
    this.sprite.style.backgroundSize = `${atlas.cols * 100}% ${atlas.rows * 100}%`;
    this.paint();
  }

  private paint(): void {
    const atlas = atlases[this.current];
    if (!atlas) return;
    const col = this.frame % atlas.cols;
    const row = Math.floor(this.frame / atlas.cols);
    const x = atlas.cols > 1 ? (col / (atlas.cols - 1)) * 100 : 0;
    const y = atlas.rows > 1 ? (row / (atlas.rows - 1)) * 100 : 0;
    this.sprite.style.backgroundPosition = `${x}% ${y}%`;
  }

  private resume(): void {
    if (!this.live || !this.visible || this.raf || this.finished) return;
    this.lastTick = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  private pause(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private readonly tick = (now: number): void => {
    this.raf = 0;
    const atlas = atlases[this.current];
    if (!atlas || !this.live || !this.visible || document.hidden) return;
    const step = 1000 / atlas.fps;
    if (now - this.lastTick >= step) {
      this.lastTick = now - ((now - this.lastTick) % step);
      if (this.frame + 1 < atlas.frames) {
        this.frame += 1;
        this.paint();
      } else if (atlas.mode === "loop") {
        this.frame = 0;
        this.paint();
      } else if (this.busy && this.current !== this.idle) {
        // The action is over: back to idle.
        this.busy = false;
        this.show(this.idle);
      } else {
        // A one-shot idle (the sleepy elephant) stays on its last frame.
        this.busy = false;
        this.finished = true;
        return;
      }
    }
    this.raf = requestAnimationFrame(this.tick);
  };
}

function init(): void {
  const roots = [...document.querySelectorAll<HTMLElement>("[data-mascot]")];
  const mascots = new Map<Element, Mascot>();
  for (const root of roots) mascots.set(root, new Mascot(root));

  // Fetch near the viewport only; play only while in it.
  const nearby = new IntersectionObserver(
    (entries, observer) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.unobserve(entry.target);
        void mascots.get(entry.target)?.start();
      }
    },
    { rootMargin: "300px 0px" },
  );
  const inView = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) mascots.get(entry.target)?.setVisible(entry.isIntersecting);
    },
    { threshold: 0.25 },
  );
  for (const root of roots) {
    nearby.observe(root);
    inView.observe(root);
  }

  document.addEventListener("visibilitychange", () => {
    for (const [root, mascot] of mascots) {
      const rect = root.getBoundingClientRect();
      mascot.setVisible(!document.hidden && rect.bottom > 0 && rect.top < innerHeight);
    }
  });
  // Asking for less motion later switches everything back to the still images.
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", (event) => {
    if (!event.matches) return;
    nearby.disconnect();
    inView.disconnect();
    for (const mascot of mascots.values()) mascot.stop();
  });
}

function allowed(): boolean {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return connection?.saveData !== true;
}

function onLoad(): void {
  if (!allowed()) return;
  // Wait for an idle moment so the first paint and interaction are never competing with it.
  if ("requestIdleCallback" in window) requestIdleCallback(init, { timeout: 2000 });
  else setTimeout(init, 200);
}

if (document.readyState === "complete") onLoad();
else addEventListener("load", onLoad, { once: true });
