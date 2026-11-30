// usage: node load.mjs big.json USERS SECONDS
import { readFileSync } from "node:fs";
import { client, pct, pick, rnd, URLS } from "./lib.mjs";
const big = JSON.parse(readFileSync(process.argv[2], "utf8"));
const users = Number(process.argv[3]), seconds = Number(process.argv[4]);
const c = client("load");
await c.ok("POST", "/api/auth/login", { email: big.email, password: big.password });
const ym = new Date().toISOString().slice(0, 7), y0 = `${new Date().getFullYear()}-01`;
const reads = [
  ["dashboard", ["/api/dashboard/stats", "/api/dashboard/trend", "/api/dashboard/recent", "/api/dashboard/watchlist", "/api/dashboard/breakdown"], 20],
  ["sales page", ["/api/sale-vouchers?page=1&limit=10", "/api/sale-vouchers/stats", "/api/inventory/variants", "/api/parties?limit=100&type=CUSTOMER"], 25],
  ["inventory page", ["/api/inventory/items"], 8],
  ["purchase page", ["/api/purchase-vouchers?page=1&limit=100", "/api/inventory/variants"], 7],
  ["batch lookup", () => [`/api/inventory/variants/${pick(big.sample.variants)}/batches`], 10],
  ["ledger", () => [`/api/parties/${pick(big.sample.custs)}/statement`], 5],
  ["analytics", [`/api/analytics/stats?mode=monthly&startMonth=${y0}&endMonth=${ym}`, `/api/analytics/revenue-vs-expenses?mode=monthly&startMonth=${y0}&endMonth=${ym}`, `/api/analytics/breakdown?mode=monthly&startMonth=${y0}&endMonth=${ym}`], 10],
];
const wsum = reads.reduce((a, r) => a + r[2], 0);
const stats = {}; const rec = (k, ms, ok) => { (stats[k] ??= { ms: [], err: 0 }); stats[k].ms.push(ms); if (!ok) stats[k].err++; };
const errors = {};
const end = Date.now() + seconds * 1000; let done = 0;
await Promise.all(Array.from({ length: users }, async () => {
  while (Date.now() < end) {
    const t0 = performance.now(); let ok = true; let label;
    if (Math.random() < 0.15) {
      label = "create sale";
      const r = await c.call("POST", "/api/sale-vouchers", { paymentType: "CASH", items: [...Array(1 + rnd(3))].map(() => ({ productId: pick(big.sample.variants), quantity: 1, salePrice: 500 })) });
      ok = r.status < 300; if (!ok) errors[`${r.status} ${JSON.stringify(r.json).slice(0, 90)}`] = (errors[`${r.status} ${JSON.stringify(r.json).slice(0, 90)}`] ?? 0) + 1;
    } else {
      let x = Math.random() * wsum; const r0 = reads.find((r) => (x -= r[2]) < 0) ?? reads[0];
      label = r0[0]; const paths = typeof r0[1] === "function" ? r0[1]() : r0[1];
      const rs = await Promise.all(paths.map((p) => c.call("GET", p)));
      for (const r of rs) if (r.status >= 300) { ok = false; errors[`${r.status} ${label}`] = (errors[`${r.status} ${label}`] ?? 0) + 1; }
    }
    rec(label, performance.now() - t0, ok); done++;
  }
}));
const all = Object.values(stats).flatMap((s) => s.ms);
const errs = Object.values(stats).reduce((a, s) => a + s.err, 0);
console.log(`\n${users} users, ${seconds}s, ${URLS.length} instance(s): ${(done / seconds).toFixed(0)} actions/s, p50 ${pct(all, 50).toFixed(0)}ms p95 ${pct(all, 95).toFixed(0)}ms p99 ${pct(all, 99).toFixed(0)}ms, errors ${errs}/${done}`);
for (const [k, s] of Object.entries(stats)) console.log(`  ${k.padEnd(15)} n=${String(s.ms.length).padStart(5)}  p50 ${pct(s.ms, 50).toFixed(0).padStart(5)}  p95 ${pct(s.ms, 95).toFixed(0).padStart(5)}  p99 ${pct(s.ms, 99).toFixed(0).padStart(5)}  err ${s.err}`);
if (Object.keys(errors).length) console.log("  errors:", errors);
