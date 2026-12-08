import type { MultipartUpload, R2Error } from "alchemy/Workers/Workerd/R2";
import * as Effect from "effect/Effect";
import type { AuthStore } from "../auth/store.ts";
import type { MediaJobs } from "../jobs/object.ts";
import type { HouseholdLibrary } from "../library/object.ts";

/**
 * A Durable Object's methods as plain effects. Calling them needs
 * `RuntimeContext`, which is on every request's fiber but which route and API
 * types cannot carry through.
 */
export type Client<T> = {
  readonly [K in keyof T]: T[K] extends (
    ...args: infer Args
  ) => Effect.Effect<infer Result, infer _Error, infer _Services>
    ? (...args: Args) => Effect.Effect<Result>
    : never;
};

export const client = <T extends object>(stub: () => T): Client<T> =>
  new Proxy({} as Client<T>, {
    get:
      (_, method) =>
      (...args: ReadonlyArray<unknown>) =>
        Effect.suspend(() => {
          const target = stub() as Record<PropertyKey, (...a: ReadonlyArray<unknown>) => unknown>;
          // biome-ignore lint/style/noNonNullAssertion: the type only allows real methods
          return Effect.orDie(target[method]!(...args) as Effect.Effect<unknown, unknown>);
        }),
  });

type Methods<Object> =
  Object extends Effect.Effect<infer Namespace, infer _E, infer _R>
    ? Namespace extends { getByName: (name: string) => infer Stub }
      ? Stub
      : never
    : never;

export type Auth = Client<Methods<typeof AuthStore>>;
export type Library = Client<Methods<typeof HouseholdLibrary>>;
export type Jobs = Client<Methods<typeof MediaJobs>>;

/** The part of the bucket binding in use, typed like the objects above. */
export interface Bucket {
  readonly head: (key: string) => Effect.Effect<{ readonly size: number } | null, R2Error>;
  readonly get: (
    key: string,
    options?: { readonly range: { readonly offset: number; readonly length: number } },
  ) => Effect.Effect<
    { readonly size: number; readonly readable?: ReadableStream<Uint8Array> | undefined } | null,
    R2Error
  >;
  readonly put: (
    key: string,
    value: Uint8Array | ReadableStream,
  ) => Effect.Effect<unknown, R2Error>;
  readonly delete: (keys: string | string[]) => Effect.Effect<void, R2Error>;
  readonly list: (options?: { readonly cursor?: string }) => Effect.Effect<
    {
      readonly objects: ReadonlyArray<{
        readonly key: string;
        readonly size: number;
        readonly uploaded: Date;
      }>;
      readonly truncated: boolean;
      readonly cursor?: string | undefined;
    },
    R2Error
  >;
  readonly createMultipartUpload: (key: string) => Effect.Effect<MultipartUpload, R2Error>;
  readonly resumeMultipartUpload: (
    key: string,
    uploadId: string,
  ) => Effect.Effect<MultipartUpload, R2Error>;
}

/** Everything the media features are built from. */
export interface MediaBackend {
  readonly bucket: Bucket;
  readonly library: (householdId: string) => Library;
  readonly jobs: Jobs;
}
