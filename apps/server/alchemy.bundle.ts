/**
 * Writes the server's workerd bundle and configuration, and nothing else: no
 * Docker, no swarm, no network. The container image build runs it
 * (`deploy/image/Dockerfile.server`), and the output is the same directory
 * `alchemy.run.ts` would hand to `docker build` for its node image.
 *
 *   NODE_OPTIONS=--conditions=bundle alchemy deploy --stage selfhost
 *
 * The condition makes `#pool` the pool in `src/pool-bundle.ts`.
 */
import * as Workerd from "@alchemy.run/workerd";
import * as Alchemy from "alchemy";
import { passphraseEncryption } from "alchemy/State/PassphraseEncryption";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import Server from "./src/worker.ts";

export default Alchemy.Stack(
  "LittleLoop",
  {
    providers: Workerd.providers(),
    state: Alchemy.localState().pipe(Layer.provide(passphraseEncryption()), Layer.orDie),
  },
  Effect.gen(function* () {
    const server = yield* Server;
    return { url: server.url };
  }),
);
