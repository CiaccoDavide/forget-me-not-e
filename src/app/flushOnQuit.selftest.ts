/**
 * Run: npx --yes vite-node src/app/flushOnQuit.selftest.ts
 *
 * Quit flush (#40): the backend waits for an ack before exiting, so the ack
 * must come after the registered flush finished — and always come.
 */
import { createFlushRegistry } from "./flushOnQuit";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

// 1. Ack only after the registered handler resolved.
{
  const log: string[] = [];
  const reg = createFlushRegistry(async () => {
    log.push("ack");
  });
  reg.register(async () => {
    await new Promise((r) => setTimeout(r, 5));
    log.push("saved");
  });
  await reg.handleRequest();
  assert(log.join(",") === "saved,ack", `order was ${log.join(",")}`);
}

// 2. Ack even when no handler is registered (no vault open).
{
  let acked = false;
  const reg = createFlushRegistry(async () => {
    acked = true;
  });
  await reg.handleRequest();
  assert(acked, "ack without handler");
}

// 3. Ack even when the handler throws.
{
  let acked = false;
  const reg = createFlushRegistry(async () => {
    acked = true;
  });
  reg.register(async () => {
    throw new Error("disk full");
  });
  await reg.handleRequest();
  assert(acked, "ack after failing handler");
}

// 4. Unregister only removes its own handler.
{
  const calls = { n: 0 };
  const reg = createFlushRegistry(async () => {});
  const off = reg.register(async () => {
    calls.n += 1;
  });
  off();
  await reg.handleRequest();
  assert(calls.n === 0, "unregistered handler not called");
  const offA = reg.register(async () => {
    calls.n += 10;
  });
  reg.register(async () => {
    calls.n += 1;
  });
  offA(); // stale unregister must not remove the newer handler
  await reg.handleRequest();
  assert((calls.n as number) === 1, `newer handler still active (calls=${calls.n})`);
}

console.log("flushOnQuit.selftest: ok");
