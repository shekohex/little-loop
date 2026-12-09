/**
 * The pool of the container image build: no swarm, no store, no Docker. It runs
 * Alchemy's own bundling and writes the node's build context (the bundle,
 * `config.capnp` and the launcher) to `.alchemy/workerd/<stack>-<stage>-pool`,
 * which `deploy/image/Dockerfile.server` then reuses. See `alchemy.bundle.ts`.
 *
 * `#pool` resolves here under the `bundle` condition (`node --conditions=bundle`),
 * which only the image build sets. The Worker's own bundle never contains this
 * file: it is built without that condition.
 */
import { ClusterBucket } from "@alchemy.run/workerd/Host";
import * as Output from "alchemy/Output";
import { Random } from "alchemy/Random";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { makePoolLayer } from "../node_modules/@alchemy.run/workerd/lib/internal/PoolHost.js";
import type { Pool as SwarmPool } from "./pool-swarm.ts";

export const Pool = makePoolLayer({
  label: "LittleLoop.Bundle",
  id: "Pool",
  settings: {},
  ingress: () => Effect.void,
  url: () => Effect.succeed({ url: "http://localhost:8787" }),
  nodes: ({ program }) =>
    // The context is written when `program` resolves. Nothing else reads it, so
    // a resource that depends on it makes the build happen.
    Effect.map(
      Random("ContextWritten", {
        bytes: program.pipe(Output.map(() => 1)) as unknown as number,
      }),
      (written) => written.text,
    ),
}).pipe(
  Layer.provide(Layer.succeed(ClusterBucket, { url: "s3://none", environment: {} })),
) as unknown as typeof SwarmPool;
