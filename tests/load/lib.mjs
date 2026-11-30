// Load-test helpers. Spreads requests round-robin over the app instances in
// PERF_URLS (no proxy in front), keeps the refresh cookie, refreshes on 401.
// These scripts create data: point them only at local servers with a throwaway database.
export const URLS = (process.env.PERF_URLS ?? "http://localhost:3201,http://localhost:3202").split(",");
for (const u of URLS) if (!/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(u) && process.env.E2E_ALLOW_REMOTE !== "1") {
  console.error(`Refusing to run against ${u}. These scripts create data; use local servers or set E2E_ALLOW_REMOTE=1.`);
  process.exit(2);
}
let rr = 0;
export const nextBase = () => URLS[rr++ % URLS.length];

export function client(name) {
  let token = null;
  const cookies = new Map();
  async function raw(method, path, body, base) {
    const headers = { "content-type": "application/json" };
    if (token) headers.authorization = `Bearer ${token}`;
    if (cookies.size) headers.cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    const t0 = performance.now();
    const res = await fetch((base ?? nextBase()) + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    const ms = performance.now() - t0;
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [kv] = c.split(";");
      const i = kv.indexOf("=");
      cookies.set(kv.slice(0, i), kv.slice(i + 1));
    }
    let json = null;
    try { json = JSON.parse(text); } catch { json = text.slice(0, 200); }
    if (json?.accessToken) token = json.accessToken;
    return { status: res.status, json, ms, bytes: text.length };
  }
  async function call(method, path, body, base) {
    let r = await raw(method, path, body, base);
    if (r.status === 401 && token && !path.startsWith("/api/auth/") && !path.startsWith("/api/platform/")) {
      await raw("POST", "/api/auth/refresh", {});
      r = await raw(method, path, body, base);
    }
    return r;
  }
  return {
    name, cookies, call,
    token: () => token,
    async ok(method, path, body, base) {
      const r = await call(method, path, body, base);
      if (r.status >= 300) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(r.json).slice(0, 300)}`);
      return r.json;
    },
  };
}

/** Run fn over items with `n` in flight at once. */
export async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

export const pct = (arr, p) => { const s = [...arr].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] : 0; };
export const rnd = (n) => Math.floor(Math.random() * n);
export const pick = (a) => a[rnd(a.length)];
export const day = (offset) => new Date(Date.now() - offset * 86_400_000).toISOString().slice(0, 10);
