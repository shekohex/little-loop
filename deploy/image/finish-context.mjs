// Turns the directory `alchemy deploy --config alchemy.bundle.ts` wrote into what the
// server image holds: the Worker's bundle, the web app, and a workerd configuration for ONE
// node that keeps everything on local disk.
//
//   node finish-context.mjs <alchemy dir> <stage> <out dir>
//
// Alchemy's own node image runs a cluster: a launcher (Node), a store (Versity) and swarm.
// A family server is one node, so none of that is needed; the configuration it generated
// already keeps Durable Objects and media on disk services, which is all workerd needs
// when it is not told to join a cluster.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [alchemyDir, stage, out] = process.argv.slice(2);
if (!alchemyDir || !stage || !out) {
  console.error("usage: finish-context.mjs <alchemy dir> <stage> <out dir>");
  process.exit(2);
}

const source = join(alchemyDir, "workerd", `littleloop-${stage}-pool`);
if (!existsSync(join(source, "config.capnp"))) {
  console.error(`no build context in ${source}: did the bundle step run?`);
  process.exit(1);
}

let config = readFileSync(join(source, "config.capnp"), "utf8");

// Alchemy names the media bucket after the stack, with a random suffix it keeps in its
// state. Every image build would get another one, and a new image would not find the
// files an older one stored. The name is only a folder under /data/r2.
const bucket = /littleloop-media-[a-z0-9-]+/g;
const names = new Set(config.match(bucket));
if (names.size !== 1) {
  console.error(`expected one media bucket name in config.capnp, found ${[...names].join(", ")}`);
  process.exit(1);
}
config = config.replace(bucket, "littleloop-media");

// The admin Worker only exists for Alchemy's database migrations, which each Durable Object
// does for itself here. Its socket would be one more open port on the compose network.
const adminSocket =
  /\s*\(\s*name = "alchemy-admin",\s*address = "[^"]*",\s*http = \(\),\s*service = "alchemy-admin",\s*\),/;
if (!adminSocket.test(config)) {
  console.error("the admin socket was not found in config.capnp: has Alchemy changed it?");
  process.exit(1);
}
config = config.replace(adminSocket, "");

mkdirSync(out, { recursive: true });
writeFileSync(join(out, "config.capnp"), config);
cpSync(join(source, "workers"), join(out, "workers"), { recursive: true });
cpSync(join(source, "admin"), join(out, "admin"), { recursive: true });
cpSync(join(source, "assets"), join(out, "assets"), { recursive: true });
console.log(`wrote ${out}`);
