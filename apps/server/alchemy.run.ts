/**
 * Everything LittleLoop runs on. `pnpm deploy` from the repository root.
 *
 * Every stage gets a workerd node, its store and a media processor (a coordinator
 * and a decoder) on the local Docker swarm. Only `prod` also gets the Cloudflare Tunnel, its DNS record and the
 * connector, so no other stage can take over the public hostname.
 */
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Docker from "@alchemy.run/docker";
import * as Workerd from "@alchemy.run/workerd";
import * as Alchemy from "alchemy";
import * as Output from "alchemy/Output";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { EdgeNetwork } from "./src/cluster.ts";
import { publicOrigin } from "./src/config.ts";
import { ProcessorToken } from "./src/media/token.ts";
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
    const network = yield* EdgeNetwork;

    // Decoding untrusted files is kept out of the public request path. The
    // processor publishes no port: its coordinator asks the server for work and
    // fetches links, and hands every file to a decoder with no network at all.
    const processorImage = yield* Docker.Image("MediaProcessorImage", {
      build: { context: `${import.meta.dirname}/../media-processor` },
      skipPush: true,
    });
    const token = yield* ProcessorToken;
    const stage = yield* Alchemy.Stage;
    // The one thing the two containers share: the coordinator's Unix socket.
    const handoff = yield* Docker.Volume("ProcessorHandoff", {});
    const scratch = yield* Docker.Volume("DecoderScratch", {});
    // Plain https hosts the importer may also fetch, for checking its guards.
    const devHosts =
      stage === "dev" ? yield* Config.String("IMPORT_DEV_HOSTS").pipe(Config.withDefault("")) : "";
    yield* Docker.Service("MediaProcessor", {
      image: processorImage,
      environment: {
        SERVER_URL: Output.interpolate`http://${server.pool}:${server.port}`,
        PROCESSOR_TOKEN: token.text,
        ...(devHosts ? { IMPORT_DEV_HOSTS: devHosts } : {}),
      },
      volumes: [{ hostPath: handoff.name as unknown as string, containerPath: "/handoff" }],
      networks: [{ name: network.name as unknown as string }],
      replicas: 1,
    });
    // A plain container, because Swarm cannot give a service no network and
    // these limits together.
    yield* Docker.Container("MediaDecoder", {
      image: processorImage,
      command: ["node", "src/decoder/main.ts"],
      user: "10002:10003",
      networkMode: "none",
      memory: "2g",
      memorySwap: "2g",
      cpus: 2,
      pidsLimit: 256,
      readOnlyRootFilesystem: true,
      capDrop: ["ALL"],
      noNewPrivileges: true,
      init: true,
      tmpfs: [{ path: "/tmp", size: "256m" }],
      volumes: [
        { hostPath: handoff.name as unknown as string, containerPath: "/handoff", readOnly: true },
        { hostPath: scratch.name as unknown as string, containerPath: "/scratch" },
      ],
      environment: { SWEEP_STRAYS: "1" },
      restart: "unless-stopped",
      start: true,
    });

    if (stage !== "prod") return { url: server.url };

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
