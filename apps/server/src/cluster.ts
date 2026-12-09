import * as Docker from "@alchemy.run/docker";

/** The network the workerd nodes share with the tunnel connector. */
export const EdgeNetwork = Docker.Network("EdgeNetwork", { driver: "overlay" });
