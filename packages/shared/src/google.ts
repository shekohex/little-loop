/**
 * Google sign-in from the Android app (docs/decisions.md, "The app's own Google
 * client"). Dependency-free: the app and the server both read it.
 */

/**
 * The web OAuth client of the publisher's Google project, which the published app
 * asks tokens for and every server takes by default. Public, not a secret.
 *
 * PUBLISHER: paste the ID here (docs/release.md, "The app's Google identity").
 * Empty turns the whole thing off: the app asks for the server's own client.
 */
export const officialGoogleAppClientId =
  "549378581088-fai15qqnf3j7a482ti8ov283gale609o.apps.googleusercontent.com";

/** Marks a nonce tied to one server. A server's own challenge never looks like this. */
export const boundNoncePrefix = "ll1.";

/**
 * What is hashed into that nonce: the address the app is talking to, and the
 * challenge that server handed out. The app works it out itself, so a server
 * cannot get it to sign for another server's address.
 */
export const boundNonceText = (origin: string, challenge: string) =>
  `littleloop-google-sign-in\n${origin}\n${challenge}`;
