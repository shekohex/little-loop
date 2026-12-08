/**
 * Runs one piece of a site's script: `node --permission … script.ts <directory>`.
 *
 * The script is a function body. It runs in an empty context where it cannot
 * make code from strings, and only plain data comes out. None of that is a wall
 * by itself; the container is: no network, no secrets, nothing worth having.
 */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

const [directory = ""] = process.argv.slice(2);

const finish = (result: unknown) =>
  writeFile(join(directory, "result.json"), JSON.stringify(result));

try {
  const body = await readFile(join(directory, "source"), "utf8");
  const answer: unknown = runInNewContext(
    `JSON.stringify((function () {${body}\n})())`,
    Object.create(null),
    { timeout: 10_000, contextCodeGeneration: { strings: false, wasm: false } },
  );
  await writeFile(join(directory, "answer.json"), String(answer));
  await finish({ ok: true, outputs: ["answer.json"], note: `${body.length} characters` });
} catch (error) {
  await finish({ ok: false, failure: "internal", detail: String(error).slice(0, 200) });
}
