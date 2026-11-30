// Seeds one large shop (1,500 items, 500 parties, 600 bills, 4,000 invoices).
// usage: node seed-big.mjs out.json — needs E2E_PLATFORM_EMAIL / E2E_PLATFORM_PASSWORD

import { writeFileSync } from "node:fs";
import { client, pool, rnd, pick, day } from "./lib.mjs";
const out = process.argv[2];
const P = client("platform");
await P.ok("POST", "/api/platform/login", { email: process.env.E2E_PLATFORM_EMAIL, password: process.env.E2E_PLATFORM_PASSWORD });
const tag = Date.now().toString(36);
const email = `bigshop-${tag}@example.test`, password = "Passw0rd123";
await P.ok("POST", "/api/platform/organizations", { businessName: `Big Shop ${tag}`, ownerName: "Big Owner", email, password, businessType: "GROCERY" });
const c = client("owner");
const me = await c.ok("POST", "/api/auth/login", { email, password });
const t0 = Date.now(); const lap = (s) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s  ${s}`);
const units = (await c.ok("GET", "/api/units")).items; const pcs = units.find((u) => u.code === "pcs");
const locs = [];
for (const n of ["Branch A", "Branch B"]) locs.push((await c.ok("POST", "/api/locations", { name: n, login: { email: `${n.replace(" ", "").toLowerCase()}-${tag}@example.test`, password: "Branch1234" } })).location);
const cats = await pool([...Array(20).keys()], 5, async (i) => (await c.ok("POST", "/api/categories", { name: `Category ${i}` })).category.id);
const brands = await pool([...Array(30).keys()], 5, async (i) => (await c.ok("POST", "/api/brands", { name: `Brand ${i}` })).brand.id);
lap("lookups");
const specs = [...Array(1500).keys()].map((i) => {
  const sized = i % 5 === 0; const kind = i % 3; // 0 plain, 1 batch, 2 expiry
  return {
    name: `Item ${String(i).padStart(4, "0")} ${pick(["Rice", "Soap", "Shirt", "Juice", "Pen", "Oil", "Tea", "Shoe"])}`,
    unitId: pcs.id, categoryId: pick(cats), brandId: pick(brands), lowStockThreshold: 5 + rnd(20),
    trackBatches: kind === 1, trackExpiry: kind === 2,
    ...(sized ? { variantOptions: [{ name: "Size", values: ["S", "M", "L"] }], variants: ["S", "M", "L"].map((s) => ({ optionValues: { Size: s }, sellingPrice: 100 + rnd(900) })) }
      : { variants: [{ sellingPrice: 50 + rnd(950) }] }),
  };
});
const products = await pool(specs, 8, async (s) => (await c.ok("POST", "/api/products", s)).product);
const variants = products.flatMap((p) => p.variants.map((v) => ({ id: v.id, batch: p.trackBatches, expiry: p.trackExpiry })));
lap(`${products.length} products / ${variants.length} variants`);
const sups = await pool([...Array(100).keys()], 8, async (i) => (await c.ok("POST", "/api/parties", { name: `Supplier ${i}`, partyType: "SUPPLIER", phone: `98${String(10000000 + i)}` })).party.id);
const custs = await pool([...Array(400).keys()], 8, async (i) => (await c.ok("POST", "/api/parties", { name: `Customer ${i}`, partyType: "CUSTOMER", phone: `97${String(10000000 + i)}` })).party.id);
lap("500 parties");
// every variant gets stock: 600 bills x ~10 lines over the last 200 days
const chunks = []; for (let i = 0; i < variants.length; i += 6) chunks.push(variants.slice(i, i + 6));
const bills = [...chunks, ...chunks.slice(0, 600 - chunks.length)].slice(0, 600);
await pool(bills, 6, async (vs, k) => c.ok("POST", "/api/purchase-vouchers", {
  partyId: pick(sups), purcType: "VAT_EXEMPT", paymentType: k % 3 ? "CASH" : "CREDIT", purchaseDate: day(200 - Math.floor(k / 3)),
  items: vs.map((v) => ({ productId: v.id, purchaseRate: 40 + rnd(400), vatApplicable: false,
    batch: { batchNumber: v.batch || v.expiry ? `L${k}-${rnd(999)}` : "", quantity: 200 + rnd(300), ...(v.expiry ? { expiryDate: day(-30 - rnd(400)) } : {}) } })),
}));
lap(`${bills.length} purchase bills`);
const sales = [...Array(4000).keys()];
let failed = 0;
await pool(sales, 8, async (k) => {
  const lines = [...Array(1 + rnd(4))].map(() => ({ productId: pick(variants).id, quantity: 1 + rnd(3), salePrice: 100 + rnd(900) }));
  const r = await c.call("POST", "/api/sale-vouchers", { partyId: k % 4 ? undefined : pick(custs), paymentType: k % 4 ? "CASH" : "CREDIT", saleDate: day(180 - Math.floor(k / 23)), items: lines });
  if (r.status >= 300) failed++;
});
lap(`4000 sales (${failed} failed)`);
await pool([...Array(300).keys()], 6, (k) => c.ok("POST", "/api/expenses", { category: pick(["Rent", "Salary", "Electricity", "Transport"]), amount: 500 + rnd(20000), expenseDate: day(rnd(180)), description: `exp ${k}` }).catch(() => null));
lap("expenses");
writeFileSync(out, JSON.stringify({ email, password, slug: me.organization?.slug, locs: locs.map((l) => l.id), sample: { variants: variants.slice(0, 50).map((v) => v.id), custs: custs.slice(0, 50), sups: sups.slice(0, 20) } }, null, 2));
