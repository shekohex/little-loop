const { request } = require("node:http");
const fs = require("node:fs");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

// In development the server runs on workerd beside Metro. Forwarding it keeps
// the browser on one origin, as in production.
const target = new URL(process.env.API_PROXY_TARGET ?? "http://localhost:8788");

config.server.enhanceMiddleware = (middleware) => (req, res, next) => {
  if (!/^\/(api\/|health$)/.test(req.url)) return middleware(req, res, next);
  const upstream = request(
    {
      host: target.hostname,
      port: target.port,
      path: req.url,
      method: req.method,
      headers: req.headers,
    },
    (response) => {
      res.writeHead(response.statusCode, response.headers);
      response.pipe(res);
    },
  );
  upstream.on("error", () => {
    res.writeHead(502);
    res.end();
  });
  req.pipe(upstream);
};

/**
 * Build flavors (`src/config/flavor.ts`). The flavor is `store` or `full`
 * (`EXPO_PUBLIC_LITTLELOOP_FLAVOR`, `full` when unset, which is also what the web
 * build is).
 *
 * 1. A module that has a flavored sibling is replaced by it: `x.ts` becomes
 *    `x.store.ts` in the store build and `x.full.ts` in the full one, when that
 *    file exists. The store build uses this to stand in for the link importer,
 *    the admin client and the other flavor's code; because the real file is then
 *    never imported by anything that is bundled, it is not in the bundle.
 * 2. Routes are found by directory scan, not by import, so the store build also
 *    blocks the importer's and the dashboard's route files, which keeps their
 *    screens (and everything only they import) out of the bundle too.
 *
 * `cacheVersion` keeps one flavor's transformed files from serving the other.
 */
const flavor = process.env.EXPO_PUBLIC_LITTLELOOP_FLAVOR === "store" ? "store" : "full";
// Likewise the app's Google client (`src/config/google.ts`), which is inlined too.
config.cacheVersion = `littleloop-${flavor}-${process.env.EXPO_PUBLIC_GOOGLE_APP_CLIENT_ID ?? ""}`;

const flavored = new Map();
const flavoredFile = (filePath) => {
  const cached = flavored.get(filePath);
  if (cached !== undefined) return cached;
  let result = null;
  const match = filePath.match(/^(.*)\.([jt]sx?)$/);
  if (match && !/\.(store|full)$/.test(match[1])) {
    const sibling = `${match[1]}.${flavor}.${match[2]}`;
    if (fs.existsSync(sibling)) result = sibling;
  }
  flavored.set(filePath, result);
  return result;
};

const upstream = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolution = (upstream ?? context.resolveRequest)(context, moduleName, platform);
  if (resolution?.type === "sourceFile") {
    const replacement = flavoredFile(resolution.filePath);
    if (replacement) return { type: "sourceFile", filePath: replacement };
  }
  return resolution;
};

if (flavor === "store") {
  const escaped = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const blocked = [
    "src/app/(parent)/import-link.tsx",
    "src/app/(parent)/imports/",
    "src/app/(admin)/",
  ];
  const own = new RegExp(`${escaped(__dirname)}/(${blocked.map(escaped).join("|")})`);
  const existing = config.resolver.blockList;
  config.resolver.blockList = [
    ...(Array.isArray(existing) ? existing : existing ? [existing] : []),
    own,
  ];
}

module.exports = config;
