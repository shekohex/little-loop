import { NotImplementedError } from "./errors.ts";

/**
 * A method nobody has written yet. It rejects with a `NotImplementedError`, so a
 * screen that forgot to check `capabilities` fails loudly instead of quietly.
 */
export const todo = <F extends (...args: never[]) => unknown>(backend: string, feature: string) =>
  (async () => {
    throw new NotImplementedError(backend, feature);
  }) as unknown as F;
