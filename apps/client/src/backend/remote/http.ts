import { ApiError } from "../errors.ts";
import { request } from "./request";

export const accept = async (response: Response) => {
  if (!response.ok) {
    throw new ApiError(response.status, await response.json().catch(() => ({})));
  }
  return response;
};

export const read = async <T>(response: Response) => (await (await accept(response)).json()) as T;

export const send = (method: string, path: string, body?: unknown) =>
  request(path, {
    method,
    ...(body === undefined
      ? {}
      : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });

/** For the questions asked while opening: better to say "no connection" than wait. */
export const soon = () => {
  const abort = new AbortController();
  setTimeout(() => abort.abort(), 10_000);
  return { signal: abort.signal };
};
