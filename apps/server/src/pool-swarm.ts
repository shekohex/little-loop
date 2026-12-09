import * as Docker from "@alchemy.run/docker";
import * as WorkerdDocker from "@alchemy.run/workerd/Docker";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

/** The network the workerd nodes share with the tunnel connector. */
export const EdgeNetwork = Docker.Network("EdgeNetwork", { driver: "overlay" });

/**
 * One workerd node on the host's Docker swarm. Durable Object and media writes
 * are acknowledged only once the store beside it has them on its volume.
 *
 * A published swarm port listens on every interface of the machine, so a
 * deployed stage publishes none: the tunnel connector and the media processor
 * reach the node over the network above. `dev` publishes the app alone, to be
 * opened on this machine. Neither publishes Alchemy's admin Worker.
 */
export const Pool = Layer.unwrap(
  Effect.map(Alchemy.Stage, (stage) =>
    WorkerdDocker.SwarmPool("Pool", {
      replicas: 1,
      network: EdgeNetwork,
      publish: stage === "dev" ? "workers" : "none",
    }),
  ),
).pipe(Layer.provide(WorkerdDocker.VersityBucket("State")));
