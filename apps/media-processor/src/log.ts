/** One JSON line per event, with nothing in it that could be a secret. */

/** An address with its query, fragment and any user name removed. */
export const redact = (value: string) => {
  const url = URL.parse(value);
  return url ? `${url.protocol}//${url.host}${url.pathname}`.slice(0, 160) : "(not an address)";
};

/** Free text, such as an error message, with every address in it redacted. */
export const scrub = (text: string) =>
  text.replace(/https?:\/\/[^\s"'<>]+/gi, (value) => redact(value)).slice(0, 300);

export const log = (message: string, fields: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ at: new Date().toISOString(), message, ...fields }));
