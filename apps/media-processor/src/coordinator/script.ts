/**
 * Has the decoder run a piece of a site's script. What comes back is a few
 * strings or nothing: that is all that is ever read from it.
 */
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Handoff } from "./handoff.ts";

export const scriptRunner = (handoff: Handoff, workRoot: string) => async (script: string) => {
  const directory = await mkdtemp(join(workRoot, "script-"));
  try {
    const source = join(directory, "script");
    await writeFile(source, script);
    const result = await handoff.run(
      "script",
      { source },
      directory,
      { maxBytes: 0, maxDurationSeconds: 0 },
      AbortSignal.timeout(60_000),
    );
    if (!result.ok) throw new Error(`the player script failed: ${result.detail}`);
    const answer = JSON.parse(await readFile(join(directory, "answer.json"), "utf8")) as Record<
      string,
      unknown
    >;
    return Object.fromEntries(
      Object.entries(answer ?? {}).filter(
        ([, value]) => typeof value === "string" && value.length <= 4096,
      ),
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
};
