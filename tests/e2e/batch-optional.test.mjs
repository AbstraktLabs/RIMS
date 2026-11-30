import { check, newShop, run, suite } from "./lib.mjs";

// Batch tracking is a per-item choice. Items without it are bought and sold as
// plain stock; items with it (or with an expiry date) keep batches, and a sale
// that names no batch takes from the one expiring first.

suite("Optional batch tracking", async () => {
  const { c: A } = await newShop("BatchOpt");
  const pcs = (await A.ok("GET", "/api/units")).items.find((u) => u.code === "pcs");
  const sup = (await A.ok("POST", "/api/parties", { name: "Sup", partyType: "SUPPLIER" })).party.id;
  const cus = (await A.ok("POST", "/api/parties", { name: "Cus", partyType: "CUSTOMER" })).party.id;
  const plain = (await A.ok("POST", "/api/products", { name: "Plain Mug", unitId: pcs.id, variants: [{ sellingPrice: 200 }] })).product;
  const lots = (await A.ok("POST", "/api/products", { name: "Lot Soap", unitId: pcs.id, trackBatches: true, variants: [{ sellingPrice: 100 }] })).product;
  const milk = (await A.ok("POST", "/api/products", { name: "Milk", unitId: pcs.id, trackExpiry: true, variants: [{ sellingPrice: 80 }] })).product;
  const pv = plain.variants[0].id;
  const lv = lots.variants[0].id;
  const stockOf = async (id) => (await A.ok("GET", "/api/inventory/variants")).products.find((p) => p.id === id)?.stockQuantity;
  // the Purchase screen always sends a batch object; batchNumber is "" for plain items
  const line = (v, qty, rate, batchNumber = "") => ({ productId: v, purchaseRate: rate, vatApplicable: false, batch: { batchNumber, quantity: qty } });

  console.log("\n# item settings");
  check("a new item has no batch tracking unless asked", plain.trackBatches === false && lots.trackBatches === true);
  check("an expiry item always tracks batches", milk.trackBatches === true);

  console.log("\n# buying");
  const bill = (await A.ok("POST", "/api/purchase-vouchers", { partyId: sup, purcType: "VAT_EXEMPT", paymentType: "CREDIT", items: [line(pv, 10, 100), line(lv, 5, 40, "L1")] })).purchase;
  check("plain and batch lines save on one bill", (await stockOf(pv)) === 10 && (await stockOf(lv)) === 5);
  check("bill lines carry the item name", bill.items.some((i) => i.productName === "Plain Mug"), bill.items.map((i) => i.productName));
  const bad = await A.post("/api/purchase-vouchers", { partyId: sup, purcType: "VAT_EXEMPT", paymentType: "CASH", items: [line(pv, 1, 100, "X9")] });
  check("a batch number on a plain item is refused", bad.status === 400, bad.json);
  await A.ok("POST", "/api/purchase-vouchers", { partyId: sup, purcType: "VAT_EXEMPT", paymentType: "CASH", items: [line(lv, 5, 50, "L2")] });

  console.log("\n# selling");
  const fefo = (await A.ok("POST", "/api/sale-vouchers", { partyId: cus, paymentType: "CASH", items: [{ productId: lv, quantity: 7, salePrice: 100 }] })).sale;
  const left = (await A.ok("GET", `/api/inventory/variants/${lv}/batches`)).batches;
  check("a batch item sold without a batch takes from the batches in turn", left.reduce((a, b) => a + Number(b.quantityAvailable), 0) === 3, left);
  const sale = (await A.ok("POST", "/api/sale-vouchers", { partyId: cus, paymentType: "CREDIT", items: [{ productId: pv, batchId: null, quantity: 4, salePrice: 200 }] })).sale;
  check("a plain item sells without a batch", (await stockOf(pv)) === 6);
  check("invoice lines carry name and unit", sale.items[0].productName === "Plain Mug" && sale.items[0].unit === "pcs", sale.items[0]);
  const over = await A.post("/api/sale-vouchers", { paymentType: "CASH", items: [{ productId: pv, quantity: 99, salePrice: 200 }] });
  check("can't sell more than is in stock", over.status >= 400, over.status);

  console.log("\n# returns, transfers, tracking changes");
  await A.ok("POST", "/api/sale-returns", { saleId: sale.id, resolution: "STORE_CREDIT", items: [{ saleItemId: sale.items[0].id, quantity: 1 }] });
  check("customer return puts a plain item back", (await stockOf(pv)) === 7);
  const pl = bill.items.find((i) => i.productId === pv);
  const pr = (await A.ok("POST", "/api/purchase-returns", { purchaseId: bill.id, items: [{ purchaseItemId: pl.id, variantId: pv, quantity: 2 }] })).purchaseReturn;
  await A.ok("POST", `/api/purchase-returns/${pr.id}/complete`, { resolution: "CREDIT_NOTE" });
  check("supplier return takes a plain item out", (await stockOf(pv)) === 5);
  const branch = (await A.ok("POST", "/api/locations", { name: "Branch", login: { email: `bo-branch-${run}@example.test`, password: "Branch1234" } })).location;
  await A.ok("POST", "/api/inventory/transfers", { toLocationId: branch.id, receive: true, items: [{ variantId: pv, quantity: 2 }] });
  check("a plain item moves between locations", (await stockOf(pv)) === 3);
  const on = await A.put(`/api/products/${plain.id}`, { name: "Plain Mug", unitId: pcs.id, trackBatches: true, variants: [{ id: pv, sellingPrice: 200 }] });
  check("batch tracking can't be turned on while stock exists", on.status === 409, on.json);
  const off = await A.put(`/api/products/${lots.id}`, { name: "Lot Soap", unitId: pcs.id, variants: [{ id: lv, sellingPrice: 100 }] });
  check("or turned off", off.status === 409, off.json);
  const listed = (await A.ok("GET", "/api/batches?status=all&limit=50")).batches;
  check("the Batches page lists batch items only", listed.length > 0 && listed.every((b) => b.productName !== "Plain Mug"), listed.map((b) => b.productName));
  await A.ok("DELETE", `/api/sale-vouchers/${fefo.id}`);
  check("deleting the sale puts its batches back", (await stockOf(lv)) === 10);
});
