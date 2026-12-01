import { check, near, newShop, suite } from "./lib.mjs";

// Purchase and sales returns made from the Purchase and Sales screens: the
// Return button on a bill/invoice, settling the money, the Returns tab, and
// deleting a return (stock and money go back).

suite("Purchase and sales returns", async () => {
  const { c: A } = await newShop("Returns");
  const pcs = (await A.ok("GET", "/api/units")).items.find((u) => u.code === "pcs");
  const shirt = (
    await A.ok("POST", "/api/products", {
      name: "Shirt",
      unitId: pcs.id,
      trackBatches: true,
      variantOptions: [{ name: "Size", values: ["S", "M"] }],
      variants: ["S", "M"].map((s) => ({ optionValues: { Size: s }, sellingPrice: 900 })),
    })
  ).product;
  const [small, medium] = shirt.variants.map((v) => v.id);
  const sup = (await A.ok("POST", "/api/parties", { name: "Supplier", partyType: "SUPPLIER" })).party.id;
  const cus = (await A.ok("POST", "/api/parties", { name: "Customer", partyType: "CUSTOMER" })).party.id;
  const balanceOf = async (id) => (await A.ok("GET", `/api/parties/${id}`)).party.balance;
  const stockOf = async (id) => (await A.ok("GET", "/api/inventory/variants")).products.find((p) => p.id === id).stockQuantity;
  const line = (variant, qty, rate, batch) => ({ productId: variant, purchaseRate: rate, vatApplicable: false, batch: { batchNumber: batch, quantity: qty } });
  const bill = async (id) => (await A.ok("GET", `/api/purchase-vouchers/${id}`)).purchase;
  const invoice = async (id) => (await A.ok("GET", `/api/sale-vouchers/${id}`)).sale;

  console.log("\n# purchase return, refunded");
  const cash = (
    await A.ok("POST", "/api/purchase-vouchers", {
      partyId: sup,
      supplierInvoiceNumber: "S-1",
      purcType: "VAT_EXEMPT",
      paymentType: "CASH",
      items: [line(small, 10, 500, "B1"), line(medium, 5, 500, "B2")],
    })
  ).purchase;
  check("bill lines start with nothing returned", cash.items.every((i) => i.returnedQuantity === 0), cash.items);
  const pr = (
    await A.ok("POST", "/api/purchase-returns", {
      purchaseId: cash.id,
      reason: "Torn",
      items: [{ purchaseItemId: cash.items[0].id, variantId: small, quantity: 2 }],
    })
  ).purchaseReturn;
  check("return value is the bill rate", near(pr.grandTotal, 1000) && pr.status === "PENDING", pr);
  const done = (await A.ok("POST", `/api/purchase-returns/${pr.id}/complete`, { resolution: "REFUND", refund: { method: "CASH" } })).purchaseReturn;
  check("refund settles it", done.status === "COMPLETED" && done.refunds.length === 1 && near(done.refunds[0].amount, 1000), done);
  check("bill shows the returned quantity", (await bill(cash.id)).items[0].returnedQuantity === 2);
  check("stock leaves", (await stockOf(small)) === 8);
  const listed = (await A.ok("GET", "/api/purchase-returns?status=ACTIVE")).items;
  check("Returns tab lists it with the supplier's bill number", listed.length === 1 && listed[0].supplierInvoiceNumber === "S-1", listed);
  const tooMany = await A.post("/api/purchase-returns", { purchaseId: cash.id, items: [{ purchaseItemId: cash.items[0].id, variantId: small, quantity: 9 }] });
  check("can't return more than is left on the bill", tooMany.status === 400, tooMany.json);
  const edit = await A.patch(`/api/purchase-vouchers/${cash.id}`, { partyId: sup, purcType: "VAT_EXEMPT", paymentType: "CASH", items: [line(small, 9, 500, "B1")] });
  check("bill with a return can't be edited", edit.status === 409, edit.json);

  await A.ok("POST", `/api/purchase-returns/${pr.id}/void`, {});
  check("deleting a settled return puts stock back", (await stockOf(small)) === 10);
  check("and clears the returned quantity", (await bill(cash.id)).items[0].returnedQuantity === 0);
  const voided = (await A.ok("GET", `/api/purchase-returns/${pr.id}`)).purchaseReturn;
  check("and cancels the refund", voided.status === "VOID" && voided.refunds.every((p) => p.status === "VOID"), voided);
  check("voided returns leave the Returns tab", (await A.ok("GET", "/api/purchase-returns?status=ACTIVE")).items.length === 0);
  const billAgain = await A.patch(`/api/purchase-vouchers/${cash.id}`, { partyId: sup, supplierInvoiceNumber: "S-1", purcType: "VAT_EXEMPT", paymentType: "CASH", items: [line(small, 10, 500, "B1"), line(medium, 5, 500, "B2")] });
  check("bill can be edited once its return is deleted", billAgain.status === 200, billAgain);

  await A.ok("PATCH", `/api/purchase-vouchers/${cash.id}/status`, { paymentStatus: "PAID" }); // new bills start unpaid; settle it so the next balances start from zero
  console.log("\n# purchase return, credit note and settle later");
  const credit = (
    await A.ok("POST", "/api/purchase-vouchers", {
      partyId: sup,
      supplierInvoiceNumber: "S-2",
      purcType: "VAT_EXEMPT",
      paymentType: "CREDIT",
      items: [line(medium, 10, 100, "B3")],
    })
  ).purchase;
  check("supplier is owed the credit bill", near(await balanceOf(sup), -1000), await balanceOf(sup));
  const cn = (await A.ok("POST", "/api/purchase-returns", { purchaseId: credit.id, items: [{ purchaseItemId: credit.items[0].id, variantId: medium, quantity: 3 }] })).purchaseReturn;
  await A.ok("POST", `/api/purchase-returns/${cn.id}/complete`, { resolution: "CREDIT_NOTE" });
  check("credit note takes it off what we owe", near(await balanceOf(sup), -700), await balanceOf(sup));
  const later = (await A.ok("POST", "/api/purchase-returns", { purchaseId: credit.id, items: [{ purchaseItemId: credit.items[0].id, variantId: medium, quantity: 1 }] })).purchaseReturn;
  check("settle later stays pending in the list", (await A.ok("GET", "/api/purchase-returns?status=ACTIVE")).items.some((r) => r.id === later.id && r.status === "PENDING"));
  await A.ok("POST", `/api/purchase-returns/${cn.id}/void`, {});
  check("deleting a credit note restores the balance", near(await balanceOf(sup), -1000 + 100), await balanceOf(sup));
  const repl = (await A.ok("POST", `/api/purchase-returns/${later.id}/complete`, { resolution: "REPLACEMENT", replacements: [] })).purchaseReturn;
  check("replacement received", repl.status === "COMPLETED" && repl.resolution === "REPLACEMENT", repl);
  const noVoid = await A.post(`/api/purchase-returns/${later.id}/void`, {});
  check("a replaced return can't be deleted", noVoid.status === 409, noVoid.json);

  console.log("\n# sales return");
  const b1 = (await A.ok("GET", `/api/inventory/variants/${small}/batches`)).batches.find((b) => b.batchNumber === "B1");
  const walkIn = (await A.ok("POST", "/api/sale-vouchers", { paymentType: "CASH", items: [{ productId: small, batchId: b1.id, quantity: 4, salePrice: 900 }] })).sale;
  check("sold", (await stockOf(small)) === 6);
  const sr = (
    await A.ok("POST", "/api/sale-returns", {
      saleId: walkIn.id,
      resolution: "REFUND",
      refundMethod: "CASH",
      items: [{ saleItemId: walkIn.items[0].id, quantity: 1, condition: "RESELLABLE" }],
    })
  ).saleReturn;
  check("walk-in refund", sr.resolution === "REFUND" && near(sr.grandTotal, 900) && sr.refunds.length === 1, sr);
  check("resellable goes back into stock", (await stockOf(small)) === 7);
  await A.ok("POST", "/api/sale-returns", { saleId: walkIn.id, resolution: "REFUND", items: [{ saleItemId: walkIn.items[0].id, quantity: 1, condition: "DAMAGED" }] });
  check("damaged is not restocked", (await stockOf(small)) === 7);
  check("invoice shows the returned quantity", (await invoice(walkIn.id)).items[0].returnedQuantity === 2);
  const credStore = await A.post("/api/sale-returns", { saleId: walkIn.id, resolution: "STORE_CREDIT", items: [{ saleItemId: walkIn.items[0].id, quantity: 1 }] });
  check("walk-in sales can't take store credit", credStore.status === 400, credStore.json);
  const over = await A.post("/api/sale-returns", { saleId: walkIn.id, items: [{ saleItemId: walkIn.items[0].id, quantity: 3 }] });
  check("can't return more than is left on the invoice", over.status === 400, over.json);
  const saleEdit = await A.patch(`/api/sale-vouchers/${walkIn.id}`, { paymentType: "CASH", items: [{ productId: small, batchId: b1.id, quantity: 4, salePrice: 900 }] });
  check("invoice with returns can't be edited", saleEdit.status === 409, saleEdit.json);
  const listedSr = (await A.ok("GET", "/api/sale-returns?status=POSTED")).items;
  check("Sales Returns tab lists both", listedSr.length === 2 && listedSr.every((r) => r.invoiceNumber === walkIn.invoiceNumber), listedSr);

  const onCredit = (await A.ok("POST", "/api/sale-vouchers", { partyId: cus, paymentType: "CREDIT", items: [{ productId: small, batchId: b1.id, quantity: 2, salePrice: 1000 }] })).sale;
  check("customer owes the invoice", near(await balanceOf(cus), 2000));
  const sc = (await A.ok("POST", "/api/sale-returns", { saleId: onCredit.id, resolution: "STORE_CREDIT", items: [{ saleItemId: onCredit.items[0].id, quantity: 1 }] })).saleReturn;
  check("store credit reduces what the customer owes", sc.resolution === "STORE_CREDIT" && near(await balanceOf(cus), 1000), await balanceOf(cus));
  const st = await A.ok("GET", `/api/parties/${cus}/statement`);
  check("statement shows the sales return", st.entries.some((e) => e.type === "SlRt" && near(e.credit, 1000)), st.entries);
  const stats = (await A.ok("GET", "/api/sale-vouchers/stats")).stats;
  check("revenue is after returns", near(stats.totalRevenue, 2800) && near(stats.cashRevenue, 1800) && near(stats.creditRevenue, 1000) && stats.totalCount === 2, stats);

  console.log("\n# delete sales returns");
  for (const r of listedSr) await A.ok("POST", `/api/sale-returns/${r.id}/void`, {});
  check("deleting returns takes the restocked item off again", (await stockOf(small)) === 5, await stockOf(small));
  const again = await A.patch(`/api/sale-vouchers/${walkIn.id}`, { paymentType: "CASH", items: [{ productId: small, batchId: b1.id, quantity: 3, salePrice: 900 }] });
  check("and the invoice can be edited again", again.status === 200, again);
  await A.ok("POST", `/api/sale-returns/${sc.id}/void`, {});
  check("customer owes the full invoice again", near(await balanceOf(cus), 2000), await balanceOf(cus));
});
