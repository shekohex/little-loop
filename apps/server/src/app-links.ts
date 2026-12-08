/**
 * What ties this origin to the Android app: the Digital Asset Links statement
 * Android checks before it sends our links to the app, and the page a browser
 * shows when such a link lands there instead.
 */
import { HttpServerResponse } from "effect/http";

const androidPackage = "me.shadykhalifa.littleloop";

/** The release signing certificate (public). See docs/decisions.md. */
const releaseCertificate =
  "32:41:CF:BB:6C:75:88:14:00:A7:E3:37:C6:B7:B4:83:93:09:6C:05:7B:D7:79:9E:BE:3D:0F:40:E5:EF:55:CE";

/**
 * The debug key every React Native project ships with. Anyone can sign with it,
 * so only the `dev` stage vouches for it.
 */
const debugCertificate =
  "FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C";

const assetLinks = (stage: string) => [
  {
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: androidPackage,
      sha256_cert_fingerprints:
        stage === "dev" ? [releaseCertificate, debugCertificate] : [releaseCertificate],
    },
  },
];

/**
 * The browser only gets here if Android did not hand the link to the app. The
 * button names our package, so no other app can receive the code.
 */
const openAppPage = (url: URL) => {
  const query = new URLSearchParams();
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");
  if (code && /^[A-Za-z0-9_-]{43}$/.test(code)) query.set("code", code);
  else query.set("error", error && /^[a-z_]{1,40}$/i.test(error) ? error : "sign_in_failed");
  const intent = `intent://app/auth?${query}#Intent;scheme=littleloop;package=${androidPackage};end`;
  return `<!doctype html>
<html lang="ar-EG" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>LittleLoop</title>
<style>
body { margin: 0; min-height: 100vh; display: flex; flex-direction: column; align-items: center;
  justify-content: center; gap: 20px; padding: 24px; box-sizing: border-box; text-align: center;
  background: #FFF9F0; color: #221827; font: 18px system-ui, sans-serif; }
img { width: 112px; height: 112px; border-radius: 26px; }
a { display: block; min-width: 240px; padding: 16px 24px; border-radius: 12px;
  background: #47203F; color: #FFF9F0; text-decoration: none; font-weight: 600; }
p { margin: 0; max-width: 20rem; }
</style>
</head>
<body>
<img src="/icon-192.png" alt="">
<p>كمّل في تطبيق LittleLoop</p>
<p lang="en" dir="ltr">Continue in the LittleLoop app</p>
<a href="${intent.replaceAll("&", "&amp;")}">افتح التطبيق · <span lang="en">Open the app</span></a>
</body>
</html>`;
};

/** `null` when the path is neither of the two. */
export const appLinkRoute = (stage: string, url: URL) => {
  if (url.pathname === "/.well-known/assetlinks.json") {
    return HttpServerResponse.jsonUnsafe(assetLinks(stage), {
      headers: { "Cache-Control": "public, max-age=300, no-transform" },
    });
  }
  if (url.pathname === "/app/auth") {
    return HttpServerResponse.text(openAppPage(url), {
      contentType: "text/html; charset=utf-8",
      headers: {
        "Cache-Control": "no-store, no-transform",
        "Referrer-Policy": "no-referrer",
        "X-Frame-Options": "DENY",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy":
          "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      },
    });
  }
  return null;
};
