// Test fixture for the CPU budget check: the real Worker plus routes that burn 30 ms of CPU, in JavaScript and in
// the runtime's native Web Crypto, one that waits 300 ms using almost none, all answering like signed-in routes
// (200 and an x-astro-pass header). Also the Numbers engine (Stage 0 gate): one person's day, and one date's list.
import { dateNumbers, personalNumbers } from "@astro/numbers";
import worker from "../../src/index";

let calls = 0;

const signedIn = (request: Request, body: unknown) =>
  new Response(JSON.stringify(body), {
    headers: {
      "content-type": "application/json",
      "x-astro-pass": (request.headers.get("cookie") ?? "").includes("astro.pass=") ? "hit" : "refresh",
      "set-cookie": "astro.pass=fixture; Path=/api"
    }
  });

export default {
  async fetch(request: Request, env: unknown, ctx: ExecutionContext) {
    const path = new URL(request.url).pathname;
    if (path === "/api/spin") {
      const end = performance.now() + 30;
      let x = 0;
      while (performance.now() < end) x += Math.sqrt(x + 1);
      return signedIn(request, { x });
    }
    if (path === "/api/spin-native") {
      const data = new Uint8Array(1 << 20);
      for (let i = 0; i < 40; i++) await crypto.subtle.digest("SHA-256", data);
      return signedIn(request, { ok: true });
    }
    if (path === "/api/numbers-person") {
      // A new person each call, so nothing is reused between calls.
      const n = calls++;
      const birth = `${1950 + (n % 60)}-${String(1 + (n % 12)).padStart(2, "0")}-${String(1 + (n % 28)).padStart(2, "0")}`;
      const r = await personalNumbers({ userId: `cpu-${n}`, profile: { birth, calculateAs: n % 2 ? "male" : "female", expression: null, sounds: true }, today: "2026-12-09", key: "cpu-budget-numbers-key-0123456789" });
      return signedIn(request, { four: r.fourDigit.length, sets: r.sets.length });
    }
    if (path === "/api/numbers-date") {
      const n = calls++;
      const r = await dateNumbers({ date: `2026-${String(1 + (n % 12)).padStart(2, "0")}-${String(1 + (n % 28)).padStart(2, "0")}`, key: "cpu-budget-numbers-key-0123456789" });
      return signedIn(request, { four: r.fourDigit.length, sets: r.sets.length });
    }
    if (path === "/api/wait") {
      // Like a sign-in waiting on bcrypt in Postgres: a long wait, almost no CPU.
      await new Promise((r) => setTimeout(r, 300));
      return signedIn(request, { ok: true });
    }
    return worker.fetch(request, env as never, ctx);
  }
};
