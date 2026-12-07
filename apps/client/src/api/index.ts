// Types only: the schemas and the HTTP API runtime stay out of the bundle.
import type { Album, ChildProfile, Household, Member } from "@littleloop/shared";
import { request } from "./request";

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`The server answered ${status}`);
    this.status = status;
  }
}

const read = async <T>(response: Response) => {
  if (!response.ok) throw new ApiError(response.status);
  return (await response.json()) as T;
};

const send = (method: string, path: string, body?: unknown) =>
  request(path, {
    method,
    ...(body === undefined
      ? {}
      : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });

const household = (id: string) => `/api/households/${encodeURIComponent(id)}`;

export const api = {
  /** `null` without a session, or when the account is not on the allowlist. */
  me: async () => {
    const response = await request("/api/me");
    return response.status === 401 ? null : read<Member>(response);
  },
  createHousehold: async () => read<Household>(await send("POST", "/api/household")),
  household: async (id: string) => read<Household>(await request(household(id))),
  saveChild: async (id: string, profile: ChildProfile | null) =>
    read<Household>(await send("PUT", `${household(id)}/child`, { profile })),
  albums: async (id: string) => read<Album[]>(await request(`${household(id)}/albums`)),
};
