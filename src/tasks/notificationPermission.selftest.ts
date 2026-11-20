/**
 * Run: npx vite-node src/tasks/notificationPermission.selftest.ts
 * Notification permission is asked once, in context (#202).
 */
import {
  createNotificationPermission,
  type PermissionDeps,
} from "./notificationPermission";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function fake(opts: { granted?: boolean; answer?: "granted" | "denied" } = {}) {
  let granted = opts.granted ?? false;
  let asked = false;
  const calls = { request: 0 };
  const deps: PermissionDeps = {
    isGranted: async () => granted,
    request: async () => {
      calls.request++;
      await new Promise((r) => setTimeout(r, 5));
      if (opts.answer === "granted") granted = true;
      return opts.answer ?? "denied";
    },
    wasAsked: () => asked,
    markAsked: () => {
      asked = true;
    },
  };
  return { perm: createNotificationPermission(deps), requests: () => calls.request };
}

// Background checks never prompt (the poll loop used to, every few hundred ms).
{
  const { perm, requests } = fake();
  for (let i = 0; i < 20; i++) assert((await perm.has()) === false, "not granted");
  assert(requests() === 0, "has() never requests");
}

// In context: asked once; after "Don't allow", automatic asks stay quiet.
{
  const { perm, requests } = fake({ answer: "denied" });
  assert((await perm.request()) === false, "denied");
  assert((await perm.request()) === false, "still denied");
  assert(requests() === 1, `asked once, got ${requests()}`);
  // An explicit tap in Settings may ask again.
  await perm.request({ explicit: true });
  assert(requests() === 2, "explicit asks again");
}

// Concurrent in-context requests share one system dialog.
{
  const { perm, requests } = fake({ answer: "granted" });
  const [a, b, c] = await Promise.all([perm.request(), perm.request(), perm.request()]);
  assert(a && b && c, "all see the grant");
  assert(requests() === 1, `one dialog, got ${requests()}`);
}

// Already granted: no dialog at all.
{
  const { perm, requests } = fake({ granted: true });
  assert((await perm.request()) === true && (await perm.has()) === true, "granted");
  assert(requests() === 0, "no dialog when granted");
}

console.log("notificationPermission.selftest: ok");
