"use client";

import React, { useMemo, useState } from "react";
import { X, Undo2, AlertCircle, Boxes } from "lucide-react";
import { api, apiError } from "@/lib/client/http";

// Return goods from a sales invoice (customer brings items back) or a purchase
// bill (goods go back to the supplier). Pick the lines and how many, then how
// the money is settled. Opened from the Return button on the Sales and
// Purchase screens.

export interface ReturnLine {
  id: string; // sale item / purchase item id
  variantId: string;
  name: string;
  batchNumber?: string | null;
  quantity: number;
  returnedQuantity: number;
  rate: number;
  lineTotal: number;
}

type SaleSettle = "REFUND" | "STORE_CREDIT";
type PurchaseSettle = "REFUND" | "CREDIT_NOTE" | "LATER";

const METHODS = [
  { value: "CASH", label: "Cash" },
  { value: "BANK_TRANSFER", label: "Bank Transfer" },
  { value: "CHEQUE", label: "Cheque" },
  { value: "MOBILE_WALLET", label: "Mobile Payment" },
];

interface Props {
  kind: "SALE" | "PURCHASE";
  docId: string;
  docNumber: string;
  partyName?: string | null;
  hasParty: boolean;
  grandTotal: number;
  paidAmount: number;
  currency: string;
  lines: ReturnLine[];
  onClose: () => void;
  onDone: (message: string) => void;
}

export function ReturnModal({ kind, docId, docNumber, partyName, hasParty, grandTotal, paidAmount, currency, lines, onClose, onDone }: Props) {
  const isSale = kind === "SALE";
  const fullyPaid = paidAmount + 0.01 >= grandTotal;
  const [qty, setQty] = useState<Record<string, string>>({});
  const [damaged, setDamaged] = useState<Record<string, boolean>>({});
  const [saleSettle, setSaleSettle] = useState<SaleSettle>(fullyPaid || !hasParty ? "REFUND" : "STORE_CREDIT");
  const [purchaseSettle, setPurchaseSettle] = useState<PurchaseSettle>(fullyPaid ? "REFUND" : "CREDIT_NOTE");
  const [method, setMethod] = useState("CASH");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // share of the bill total each unit carries (covers bill discount and VAT)
  const sumLines = lines.reduce((a, l) => a + l.lineTotal, 0);
  const unitValue = (l: ReturnLine) => (l.quantity > 0 && sumLines > 0 ? ((l.lineTotal / sumLines) * grandTotal) / l.quantity : l.rate);
  const left = (l: ReturnLine) => Math.max(0, Math.round((l.quantity - l.returnedQuantity) * 1000) / 1000);

  const picked = useMemo(
    () =>
      lines
        .map((l) => ({ line: l, q: Number(qty[l.id]) || 0 }))
        .filter((x) => x.q > 0),
    [lines, qty],
  );
  const estimate = picked.reduce((a, x) => a + x.q * unitValue(x.line), 0);
  const tooMuch = picked.find((x) => x.q > left(x.line) + 0.0005);
  const money = (n: number) => `${currency} ${n.toFixed(2)}`;

  const returnAll = () => setQty(Object.fromEntries(lines.map((l) => [l.id, left(l) > 0 ? String(left(l)) : ""])));

  const submit = async () => {
    setError(null);
    if (!picked.length) return setError("Enter how many to return on at least one item.");
    if (tooMuch) return setError(`Only ${left(tooMuch.line)} of ${tooMuch.line.name} can still be returned.`);
    setSaving(true);
    try {
      if (isSale) {
        const res = await api.post<{ saleReturn: { number: string; grandTotal: number; resolution: string } }>("/api/sale-returns", {
          saleId: docId,
          resolution: saleSettle,
          refundMethod: method,
          reason: reason.trim() || null,
          items: picked.map((x) => ({ saleItemId: x.line.id, quantity: x.q, condition: damaged[x.line.id] ? "DAMAGED" : "RESELLABLE" })),
        });
        const r = res.data.saleReturn;
        onDone(`Sales return ${r.number} saved — ${money(Number(r.grandTotal))} ${r.resolution === "REFUND" ? "refunded" : "added as store credit"}.`);
      } else {
        const res = await api.post<{ purchaseReturn: { id: string; number: string; grandTotal: number } }>("/api/purchase-returns", {
          purchaseId: docId,
          reason: reason.trim() || null,
          items: picked.map((x) => ({ purchaseItemId: x.line.id, variantId: x.line.variantId, quantity: x.q })),
        });
        const r = res.data.purchaseReturn;
        if (purchaseSettle !== "LATER") {
          try {
            await api.post(`/api/purchase-returns/${r.id}/complete`, {
              resolution: purchaseSettle,
              refund: purchaseSettle === "REFUND" ? { method } : undefined,
            });
          } catch (err) {
            onDone(`Purchase return ${r.number} saved, but it couldn't be settled: ${apiError(err)}. Settle it from the Purchase Returns tab.`);
            return;
          }
        }
        const how =
          purchaseSettle === "REFUND" ? "refund received" : purchaseSettle === "CREDIT_NOTE" ? "taken off what you owe" : "settle it later from the Purchase Returns tab";
        onDone(`Purchase return ${r.number} saved — ${money(Number(r.grandTotal))}, ${how}.`);
      }
    } catch (err) {
      setError(apiError(err, "Couldn't save the return."));
    } finally {
      setSaving(false);
    }
  };

  const option = (active: boolean) =>
    `flex-1 rounded-lg border px-3 py-2 text-left transition-colors ${active ? "border-[#044d73] bg-[#044d73]/5 ring-1 ring-[#044d73]" : "border-slate-200 bg-white hover:border-slate-300"}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-4 backdrop-blur-sm overflow-y-auto" onClick={() => !saving && onClose()}>
      <div className="w-full max-w-2xl max-h-[92vh] flex flex-col rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden my-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between bg-[#044d73] px-5 sm:px-6 py-4 text-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10">
              <Undo2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-semibold text-white">{isSale ? "Sales Return" : "Purchase Return"}</h2>
              <p className="text-xs text-white/80 truncate">
                {docNumber}
                {partyName ? ` · ${partyName}` : isSale ? " · Walk-in" : ""}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} disabled={saving} className="rounded-lg p-1.5 text-white/80 hover:bg-white/10 hover:text-white transition-colors">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 flex flex-col gap-5">
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{isSale ? "Items coming back" : "Items going back to the supplier"}</p>
              <button type="button" onClick={returnAll} className="text-xs font-semibold text-[#044d73] hover:underline">
                Return all
              </button>
            </div>
            <div className="rounded-xl border border-slate-200 divide-y divide-slate-100">
              {lines.map((l) => {
                const can = left(l);
                return (
                  <div key={l.id} className={`flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 p-3 ${can <= 0 ? "opacity-50" : ""}`}>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-800">{l.name}</p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[11px] text-slate-500">
                        {l.batchNumber && (
                          <span className="inline-flex items-center gap-1 rounded bg-[#044d73]/10 px-1.5 text-[10px] font-semibold text-[#044d73] border border-[#044d73]/20">
                            <Boxes className="w-2.5 h-2.5" /> B: {l.batchNumber}
                          </span>
                        )}
                        <span>
                          {isSale ? "Sold" : "Bought"} {l.quantity} @ {money(l.rate)}
                        </span>
                        {l.returnedQuantity > 0 && <span className="text-amber-700">· {l.returnedQuantity} already returned</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {isSale && (
                        <select
                          value={damaged[l.id] ? "DAMAGED" : "RESELLABLE"}
                          disabled={can <= 0}
                          onChange={(e) => setDamaged((d) => ({ ...d, [l.id]: e.target.value === "DAMAGED" }))}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-700 outline-none focus:border-[#044d73]"
                          title="Resellable goes back into stock; damaged is not restocked"
                        >
                          <option value="RESELLABLE">Back to stock</option>
                          <option value="DAMAGED">Damaged</option>
                        </select>
                      )}
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={can}
                          step="any"
                          disabled={can <= 0}
                          placeholder="0"
                          value={qty[l.id] ?? ""}
                          onChange={(e) => setQty((q) => ({ ...q, [l.id]: e.target.value }))}
                          className="w-20 rounded-lg border border-slate-200 px-2 py-1.5 text-sm text-right outline-none focus:border-[#044d73] focus:ring-1 focus:ring-[#044d73]"
                          aria-label={`Quantity of ${l.name} to return`}
                        />
                        <span className="text-[11px] text-slate-400 w-14">of {can}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">{isSale ? "Give the money back as" : "How the supplier settles it"}</p>
            {isSale ? (
              <div className="flex flex-col sm:flex-row gap-2">
                <button type="button" onClick={() => setSaleSettle("REFUND")} className={option(saleSettle === "REFUND")}>
                  <p className="text-sm font-semibold text-slate-800">Refund</p>
                  <p className="text-[11px] text-slate-500">Pay the customer back now</p>
                </button>
                <button
                  type="button"
                  disabled={!hasParty}
                  onClick={() => setSaleSettle("STORE_CREDIT")}
                  className={`${option(saleSettle === "STORE_CREDIT")} disabled:opacity-40 disabled:cursor-not-allowed`}
                  title={hasParty ? undefined : "Walk-in sales can only be refunded"}
                >
                  <p className="text-sm font-semibold text-slate-800">Store credit</p>
                  <p className="text-[11px] text-slate-500">{hasParty ? "Reduce what the customer owes" : "Needs a customer account"}</p>
                </button>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row gap-2">
                <button type="button" onClick={() => setPurchaseSettle("REFUND")} className={option(purchaseSettle === "REFUND")}>
                  <p className="text-sm font-semibold text-slate-800">Refund</p>
                  <p className="text-[11px] text-slate-500">Supplier pays you back</p>
                </button>
                <button type="button" onClick={() => setPurchaseSettle("CREDIT_NOTE")} className={option(purchaseSettle === "CREDIT_NOTE")}>
                  <p className="text-sm font-semibold text-slate-800">Credit note</p>
                  <p className="text-[11px] text-slate-500">Reduce what you owe them</p>
                </button>
                <button type="button" onClick={() => setPurchaseSettle("LATER")} className={option(purchaseSettle === "LATER")}>
                  <p className="text-sm font-semibold text-slate-800">Settle later</p>
                  <p className="text-[11px] text-slate-500">Refund, credit note or replacement</p>
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {((isSale && saleSettle === "REFUND") || (!isSale && purchaseSettle === "REFUND")) && (
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium text-slate-600">Refund method</span>
                <select value={method} onChange={(e) => setMethod(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#044d73]">
                  {METHODS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="flex flex-col gap-1 sm:col-span-1">
              <span className="text-xs font-medium text-slate-600">Reason (optional)</span>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={255}
                placeholder={isSale ? "e.g. Wrong size" : "e.g. Damaged on arrival"}
                className="rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#044d73] focus:ring-1 focus:ring-[#044d73]"
              />
            </label>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-600">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 px-4 sm:px-6 py-4 shrink-0">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Return value</p>
            <p className="text-lg font-bold text-slate-800">≈ {money(estimate)}</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} disabled={saving} className="flex-1 sm:flex-none bg-white border border-slate-200 text-slate-600 font-medium text-sm px-4 py-2.5 rounded-lg disabled:opacity-50">
              Cancel
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={saving || !picked.length}
              className="flex-1 sm:flex-none bg-[#044d73] hover:bg-[#033d5c] text-white font-semibold text-sm px-5 py-2.5 rounded-lg disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Return"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
