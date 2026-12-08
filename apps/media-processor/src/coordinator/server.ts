/** Talking to the LittleLoop server over the private network. */
import { createWriteStream, openAsBlob } from "node:fs";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Job, JobKind, Status } from "../protocol.ts";

const server = process.env.SERVER_URL;
const processorToken = process.env.PROCESSOR_TOKEN;
if (!server || !processorToken) throw new Error("SERVER_URL and PROCESSOR_TOKEN are required");

export const serverUrl = server;

/** The job was taken away: cancelled, deleted or given to someone else. */
export class Lost extends Error {}

const request = async (path: string, token: string, init: RequestInit = {}) => {
  const response = await fetch(`${server}/api/internal/${path}`, {
    ...init,
    headers: { ...init.headers, authorization: `Bearer ${token}` },
  });
  if (response.status === 409) throw new Lost(`${path.split("/").pop()} answered 409`);
  if (!response.ok) throw new Error(`${path.split("/").pop()} answered ${response.status}`);
  return response;
};

/** The processor's own token can do two things: say how it is, and ask for work. */
export const report = async (status: Status) => {
  await request("status", processorToken, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(status),
  });
};

export const claim = async (kind: JobKind) => {
  const response = await request(`jobs/claim?kind=${kind}`, processorToken, { method: "POST" });
  return response.status === 204 ? null : ((await response.json()) as Job);
};

/** Everything else is done with the job's token, and only for that job. */
const jobRequest = (job: Job, action: string, init?: RequestInit) =>
  request(`jobs/${job.kind}/${job.householdId}/${job.videoId}/${action}`, job.token, init);

export const post = async (job: Job, action: string, body?: unknown) => {
  await jobRequest(job, action, {
    method: "POST",
    ...(body === undefined
      ? {}
      : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });
};

export const getSource = async (job: Job, target: string, signal: AbortSignal) => {
  const response = await jobRequest(job, "source", { signal });
  if (!response.body) throw new Error("empty source");
  let received = 0;
  const bounded = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      received += chunk.length;
      done(received > job.limits.maxBytes ? new Error("source is too large") : null, chunk);
    },
  });
  await pipeline(
    Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]),
    bounded,
    createWriteStream(target),
  );
};

export const putOutput = async (job: Job, name: string, path: string, type: string) => {
  const body = await openAsBlob(path, { type });
  await jobRequest(job, `outputs/${name}`, { method: "PUT", body });
};
