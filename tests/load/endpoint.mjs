// usage: node endpoint.mjs big.json PATH... — requests per second one endpoint sustains with 30 in flight

import { readFileSync } from "node:fs";
import { client, pct } from "./lib.mjs";
const big = JSON.parse(readFileSync(process.argv[2], "utf8"));
const c = client("one"); await c.ok("POST", "/api/auth/login", { email: big.email, password: big.password });
for (const path of process.argv.slice(3)) {
  const ms = []; const end = Date.now() + 8000; let n = 0;
  await Promise.all(Array.from({ length: 30 }, async () => { while (Date.now() < end) { const r = await c.call("GET", path); ms.push(r.ms); n++; } }));
  console.log(`${(n / 8).toFixed(0).padStart(5)} req/s  p50 ${pct(ms, 50).toFixed(0).padStart(4)}ms  ${path}`);
}
