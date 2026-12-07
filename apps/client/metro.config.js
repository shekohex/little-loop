const { request } = require("node:http");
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

module.exports = config;
