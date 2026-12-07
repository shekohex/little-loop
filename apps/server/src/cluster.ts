import * as Docker from "@alchemy.run/docker";
import * as WorkerdDocker from "@alchemy.run/workerd/Docker";
import * as Layer from "effect/Layer";

/** The network the workerd nodes share with the tunnel connector. */
export const EdgeNetwork = Docker.Network("EdgeNetwork", { driver: "overlay" });

/**
 * One workerd node on the host's Docker swarm. Durable Object and media writes
 * are acknowledged only once the store beside it has them on its volume.
 */
export const Pool = WorkerdDocker.SwarmPool("Pool", {
  replicas: 1,
  network: EdgeNetwork,
}).pipe(Layer.provide(WorkerdDocker.VersityBucket("State")));
