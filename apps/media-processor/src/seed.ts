/**
 * Gives a server without any sprite pack its first one, from inside the
 * coordinator, which already holds the processor's token:
 *
 *   docker exec -i <coordinator> node src/seed.ts < pack.zip
 */
const server = process.env.SERVER_URL;
const token = process.env.PROCESSOR_TOKEN;
if (!server || !token) throw new Error("SERVER_URL and PROCESSOR_TOKEN are required");

const chunks: Buffer[] = [];
for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
const response = await fetch(`${server}/api/internal/sprites/seed`, {
  method: "POST",
  headers: { authorization: `Bearer ${token}` },
  body: Buffer.concat(chunks),
});
const said = await response.text();
console.log(
  response.status === 204
    ? "The server already has a sprite pack; nothing was changed."
    : `${response.status} ${said}`,
);
process.exitCode = response.ok ? 0 : 1;
