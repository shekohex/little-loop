/** The store build: no server dashboard, so no admin client. */
import { createStubBackend } from "../stub.ts";

export const adminApi = createStubBackend("self-hosted").admin;
