// Two or more app instances, no proxy: concurrent sales, last-unit race, sessions,
// login limits and suspension must behave as on one server. usage: node cluster.mjs

// Correctness with two app instances and no proxy: requests alternate between them.
import { client, pool, URLS } from "./lib.mjs";
const [A, B] = URLS;
let pass = 0, fail = 0;
const check = (l, c, x) => { if (c) pass++; else fail++; console.log(c ? "  ✓" : "  ✗", l, c || x === undefined ? "" : JSON.stringify(x).slice(0, 300)); };
const P = client("platform");
await P.ok("POST", "/api/platform/login", { email: process.env.E2E_PLATFORM_EMAIL, password: process.env.E2E_PLATFORM_PASSWORD }, A);
const tag = Date.now().toString(36);
const email = `cluster-${tag}@example.test`, password = "Passw0rd123";
await P.ok("POST", "/api/platform/organizations", { businessName: `Cluster ${tag}`, ownerName: "Owner", email, password }, A);
const c = client("owner");
const org = (await c.ok("POST", "/api/auth/login", { email, password }, A)).organization;
const pcs = (await c.ok("GET", "/api/units")).items.find((u) => u.code === "pcs");
const mk = async (name, trackBatches = false) => (await c.ok("POST", "/api/products", { name, unitId: pcs.id, trackBatches, variants: [{ sellingPrice: 100 }] })).product.variants[0].id;
const vs = await Promise.all(["A", "B", "C", "D", "E"].map((n, i) => mk(`Item ${n}`, i % 2 === 1)));
const last = await mk("Last One");
const sup = (await c.ok("POST", "/api/parties", { name: "Sup", partyType: "SUPPLIER" })).party.id;
await c.ok("POST", "/api/purchase-vouchers", { partyId: sup, purcType: "VAT_EXEMPT", paymentType: "CASH",
  items: [...vs.map((v, i) => ({ productId: v, purchaseRate: 50, vatApplicable: false, batch: { batchNumber: i % 2 ? `L${i}` : "", quantity: 1000 } })), { productId: last, purchaseRate: 50, vatApplicable: false, batch: { batchNumber: "", quantity: 1 } }] });
const stock = async () => Object.fromEntries((await c.ok("GET", "/api/inventory/variants")).products.map((p) => [p.id, p.stockQuantity]));

console.log("\n# 300 concurrent sales on the same 5 items, shuffled order, both instances");
const before = await stock(); const sold = {};
const shuffle = (a) => a.map((x) => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map((x) => x[1]);
const res = await pool([...Array(300).keys()], 40, async () => {
  const items = shuffle(vs).slice(0, 2 + Math.floor(Math.random() * 4)).map((v) => ({ productId: v, quantity: 1 + Math.floor(Math.random() * 2), salePrice: 100 }));
  const r = await c.call("POST", "/api/sale-vouchers", { paymentType: "CASH", items });
  if (r.status < 300) for (const it of items) sold[it.productId] = (sold[it.productId] ?? 0) + it.quantity;
  return r;
});
const bad = res.filter((r) => r.status >= 300);
check(`no failed sales (${bad.length} failed)`, bad.length === 0, bad.slice(0, 3).map((r) => [r.status, r.json]));
const after = await stock();
check("stock dropped by exactly what was sold", vs.every((v) => after[v] === before[v] - (sold[v] ?? 0)), vs.map((v) => [before[v], sold[v], after[v]]));
const nums = [];
for (let p = 1; ; p++) { const r = await c.ok("GET", `/api/sale-vouchers?page=${p}&limit=100`); nums.push(...r.sales.map((s) => s.invoiceNumber)); if (p >= r.pagination.totalPages) break; }
const ints = nums.map((n) => Number(n.replace(/\D/g, ""))).sort((a, b) => a - b);
check("invoice numbers unique and gap-free", new Set(nums).size === nums.length && ints[0] === 1 && ints.at(-1) === nums.length, [nums.length, ints[0], ints.at(-1)]);
check("no temporary numbers left behind", nums.every((n) => !n.startsWith("~")), nums.filter((n) => n.startsWith("~")).slice(0, 3));

console.log("\n# 20 buyers race for the last unit");
const race = await Promise.all([...Array(20)].map(() => c.call("POST", "/api/sale-vouchers", { paymentType: "CASH", items: [{ productId: last, quantity: 1, salePrice: 100 }] })));
check("exactly one wins", race.filter((r) => r.status < 300).length === 1, race.map((r) => r.status));
check("stock is zero, never negative", (await stock())[last] === 0);

console.log("\n# sessions across instances");
const s = client("s");
await s.ok("POST", "/api/auth/login", { email, password }, A);
const oldCookie = [...s.cookies.entries()].find(([k]) => k.includes("refresh"));
const r1 = await s.call("POST", "/api/auth/refresh", {}, B);
check("refresh issued on A works on B", r1.status === 200, r1.json);
const replay = client("replay"); replay.cookies.set(oldCookie[0], oldCookie[1]);
const r2 = await replay.call("POST", "/api/auth/refresh", {}, A);
check("the used refresh token is refused on A", r2.status === 401, r2.status);
check("token from B works on A", (await s.call("GET", "/api/auth/me", undefined, A)).status === 200);
await s.ok("POST", "/api/auth/logout", {}, A);
check("logout on A ends the session on B", (await s.call("POST", "/api/auth/refresh", {}, B)).status === 401);

console.log("\n# login limit is shared (5 per email per 15 min)");
const w = client("w"); const codes = [];
for (let i = 0; i < 7; i++) codes.push((await w.call("POST", "/api/auth/login", { email: `nobody-${tag}@example.test`, password: "wrong" }, i % 2 ? B : A)).status);
check("6th attempt is blocked whichever instance it hits", codes.slice(0, 5).every((x) => x === 401) && codes[5] === 429 && codes[6] === 429, codes);

console.log("\n# suspension seen by both instances at once");
await P.ok("PATCH", `/api/platform/organizations/${org.id}`, { status: "SUSPENDED" }, A);
const blockedA = await c.call("POST", "/api/parties", { name: "x", partyType: "CUSTOMER" }, A);
const blockedB = await c.call("POST", "/api/parties", { name: "y", partyType: "CUSTOMER" }, B);
check("writes blocked on both right away", blockedA.status === 403 && blockedB.status === 403, [blockedA.status, blockedB.status]);
console.log(`\ncluster: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
