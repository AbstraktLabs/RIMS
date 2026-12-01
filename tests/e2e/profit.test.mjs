import { check, near, newShop, suite } from "./lib.mjs";

// Net profit counts the cost of what was sold, not everything bought:
// stock still on the shelf isn't a loss. The pages show this working.

suite("Profit working", async () => {
  const { c: A } = await newShop("Profit");
  const units = await A.ok("GET", "/api/units");
  const pcs = (units.items ?? units).find((u) => u.code === "pcs");
  const mk = async (name, price) => (await A.ok("POST", "/api/products", { name, unitId: pcs.id, variants: [{ sellingPrice: price }] })).product.variants[0].id;
  const phone = await mk("Phone", 4400);
  const sample = await mk("Free Sample", 500);
  const sup = await A.ok("POST", "/api/parties", { name: "Supplier", partyType: "SUPPLIER" });
  const supId = sup.id ?? sup.party?.id;
  const today = new Date().toISOString().slice(0, 10);
  const month = today.slice(0, 7);

  // bought 100 phones for 210,000 and 10 samples for nothing; sold half the phones
  await A.ok("POST", "/api/purchases", { partyId: supId, items: [{ variantId: phone, quantity: 100, unitCost: 2100 }, { variantId: sample, quantity: 10, unitCost: 0 }] });
  await A.ok("POST", "/api/expenses", { description: "Rent", amount: 10000, expenseDate: today });
  await A.ok("POST", "/api/sales", { channel: "POS", items: [{ variantId: phone, quantity: 50, unitPrice: 4400 }, { variantId: sample, quantity: 2, unitPrice: 500 }], payments: [{ amount: 221000, method: "CASH" }] });

  console.log("\n# dashboard");
  const d = await A.ok("GET", `/api/dashboard/stats?startMonth=${month}&endMonth=${month}`);
  const w = d.working;
  check("profit = sales − cost of items sold − expenses", near(d.stats.netProfit, 221000 - 105000 - 10000), d.stats);
  check("cost of items sold is only what was sold", near(w.costOfGoods, 105000), w);
  check("purchases are reported apart from cost", near(w.purchases, 210000) && near(w.expenses, 10000), w);
  check("unsold stock is shown at cost", near(w.stockValue, 105000), w);
  check("sales with no cost are flagged", w.noCostSales.lines === 1 && near(w.noCostSales.revenue, 1000), w.noCostSales);
  check("stock with no cost is flagged", w.noCostStockItems === 1, w);

  console.log("\n# analytics");
  const a = await A.ok("GET", `/api/analytics/stats?startMonth=${month}&endMonth=${month}`);
  check("analytics agrees with the dashboard", near(a.netProfit, d.stats.netProfit) && near(a.totalExpense, 115000), a);
  check("analytics shows the same working", near(a.working.costOfGoods, 105000) && near(a.working.stockValue, 105000), a.working);
});
