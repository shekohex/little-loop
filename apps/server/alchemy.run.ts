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
import { passphraseEncryption } from "alchemy/State/PassphraseEncryption";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { EdgeNetwork } from "./src/cluster.ts";
import { publicOrigin } from "./src/config.ts";
import { ProcessorToken } from "./src/media/token.ts";
import Server from "./src/worker.ts";

const zoneName = "0iq.xyz";
const cloudflaredImage = "cloudflare/cloudflared:2026.12.0";
// BgUtils' token server (github.com/Brainicism/bgutil-ytdlp-pot-provider 2.0.2).
const tokenServerImage =
  "brainicism/bgutil-ytdlp-pot-provider@sha256:d7d34108b76e52c7d3b575fe9e797e4bf41c1b2a08f80c5292eff6f851ce8472";
// It prints every token it makes; this keeps only its warnings and errors.
const quietNode = "--import=data:text/javascript,console.log=console.debug=()=>{}";

export default Alchemy.Stack(
  "LittleLoop",
  {
    providers: Layer.mergeAll(Docker.providers(), Workerd.providers(), Cloudflare.providers()),
    // The secrets in it are sealed with `ALCHEMY_STATE_PASSPHRASE`.
    state: Alchemy.localState().pipe(Layer.provide(passphraseEncryption()), Layer.orDie),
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
    const setting = (name: string) => Config.String(name).pipe(Config.withDefault(""));
    // Plain https hosts the importer may also fetch, for checking its guards.
    const devHosts = stage === "dev" ? yield* setting("IMPORT_DEV_HOSTS") : "";
    // Optional, and off unless the operator asks: see docs/decisions.md.
    const cookiesSecret = yield* setting("IMPORT_COOKIES_SECRET");
    const proxySecret = yield* setting("IMPORT_PROXY_SECRET");
    const youtubeSteps = yield* setting("YT_STEPS");
    const useTokens = ["1", "true"].includes(yield* setting("YT_SESSION_ENABLED"));

    // The token server runs Google's attestation script. It shares a network
    // with the coordinator alone, and publishes nothing.
    const sessionNetwork = useTokens
      ? yield* Docker.Network("SessionNetwork", { driver: "overlay" })
      : null;
    const session = sessionNetwork
      ? yield* Docker.Service("YoutubeSession", {
          image: tokenServerImage,
          environment: { NODE_OPTIONS: quietNode },
          networks: [{ name: sessionNetwork.name as unknown as string }],
          replicas: 1,
        })
      : null;

    yield* Docker.Service("MediaProcessor", {
      image: processorImage,
      environment: {
        SERVER_URL: Output.interpolate`http://${server.pool}:${server.port}`,
        PROCESSOR_TOKEN: token.text,
        ...(devHosts ? { IMPORT_DEV_HOSTS: devHosts } : {}),
        ...(youtubeSteps ? { YT_STEPS: youtubeSteps } : {}),
        ...(session ? { YT_SESSION_SERVER: Output.interpolate`http://${session.name}:4416` } : {}),
        ...(cookiesSecret ? { IMPORT_COOKIES_FILE: "/run/secrets/cookies.json" } : {}),
        ...(proxySecret ? { IMPORT_PROXY_FILE: "/run/secrets/proxy" } : {}),
      },
      // Made by the operator with `docker secret create`. Only the coordinator
      // is given them.
      secrets: [
        [cookiesSecret, "cookies.json"],
        [proxySecret, "proxy"],
      ].flatMap(([source, target]) =>
        source && target ? [{ source, target, uid: "10001", mode: 0o400 }] : [],
      ),
      volumes: [{ hostPath: handoff.name as unknown as string, containerPath: "/handoff" }],
      networks: [network, ...(sessionNetwork ? [sessionNetwork] : [])].map((each) => ({
        name: each.name as unknown as string,
      })),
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
