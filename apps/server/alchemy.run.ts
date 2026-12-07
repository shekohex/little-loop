/**
 * Everything LittleLoop runs on. `pnpm deploy` from the repository root.
 *
 * Every stage gets a workerd node and its store on the local Docker swarm.
 * Only `prod` also gets the Cloudflare Tunnel, its DNS record and the
 * connector, so no other stage can take over the public hostname.
 */
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Docker from "@alchemy.run/docker";
import * as Workerd from "@alchemy.run/workerd";
import * as Alchemy from "alchemy";
import * as Output from "alchemy/Output";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { EdgeNetwork } from "./src/cluster.ts";
import { publicOrigin } from "./src/config.ts";
import Server from "./src/worker.ts";

const zoneName = "0iq.xyz";
const cloudflaredImage = "cloudflare/cloudflared:2026.12.0";

export default Alchemy.Stack(
  "LittleLoop",
  {
    providers: Layer.mergeAll(Docker.providers(), Workerd.providers(), Cloudflare.providers()),
    state: Alchemy.localState(),
  },
  Effect.gen(function* () {
    const server = yield* Server;
    if ((yield* Alchemy.Stage) !== "prod") return { url: server.url };

    const origin = yield* publicOrigin;
    const hostname = new URL(origin).hostname;
    const tunnel = yield* Cloudflare.Tunnel.Tunnel("Tunnel", {
      name: "little-loop",
      ingress: [
        { hostname, service: Output.interpolate`http://${server.pool}:${server.port}` },
        { service: "http_status:404" },
      ],
    });
    const zone = Cloudflare.Zone.Zone.lookup({ name: zoneName });
    yield* Cloudflare.DNS.Record("Dns", {
      zoneId: zone.zoneId,
      name: hostname,
      type: "CNAME",
      content: Output.interpolate`${tunnel.tunnelId}.cfargotunnel.com`,
      proxied: true,
    });
    const network = yield* EdgeNetwork;
    yield* Docker.Service("Connector", {
      image: cloudflaredImage,
      args: ["tunnel", "--no-autoupdate", "run"],
      environment: { TUNNEL_TOKEN: tunnel.token },
      networks: [{ name: network.name as unknown as string }],
      replicas: 1,
    });
    return { url: server.url, publicUrl: origin };
  }),
);
