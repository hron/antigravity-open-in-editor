import { handleHookPayload, type HookPayload } from "./hook.js";

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

try {
  const raw = await readStdin();
  if (raw.trim().length > 0) {
    const payload = JSON.parse(raw) as HookPayload;
    const output = await handleHookPayload(payload);
    process.stdout.write(`${JSON.stringify(output)}\n`);
  } else {
    process.stdout.write("{}\n");
  }
} catch {
  process.stdout.write("{}\n");
}
