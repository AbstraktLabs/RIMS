"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Trash2, Undo2 } from "lucide-react";
import { api, apiError } from "@/lib/client/http";

// The Returns tab on the Sales and Purchase screens: every return made against
// an invoice or bill at this location, with its items, and delete (which puts
// the stock back and undoes the refund or credit).

interface Row {
  id: string;
  number: string;
  returnDate: string;
  status: string;
  resolution: string | null;
  grandTotal: number;
  reason: string | null;
  invoiceNumber?: string | null;
  purchaseNumber?: string | null;
  supplierInvoiceNumber?: string | null;
  customerName?: string | null;
  partyName?: string | null;
}

interface DetailItem {
  id: string;
  displayName: string;
  quantity: number;
  lineTotal: number;
  condition?: string;
  lotNumber?: string | null;
}

interface Detail {
  items: DetailItem[];
  refunds: Array<{ amount: number; method: string; status: string }>;
}

const RESOLUTION: Record<string, string> = {
  REFUND: "Refund",
  STORE_CREDIT: "Store credit",
  CREDIT_NOTE: "Credit note",
  REPLACEMENT: "Replacement",
};

interface Props {
  kind: "SALE" | "PURCHASE";
  locationId?: string | null;
  canManage: boolean;
  currency: string;
  refreshKey: number;
  onChanged: (message: string) => void;
}

export function ReturnsList({ kind, locationId, canManage, currency, refreshKey, onChanged }: Props) {
  const isSale = kind === "SALE";
  const base = isSale ? "/api/sale-returns" : "/api/purchase-returns";
  const [rows, setRows] = useState<Row[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, Detail>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Row | null>(null);

  const money = (n: number) => `${currency} ${Number(n).toFixed(2)}`;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ items: Row[]; total: number; totalPages: number }>(base, {
        params: { page, limit: 25, status: isSale ? "POSTED" : "ACTIVE", locationId: locationId ?? undefined },
      });
      setRows(res.data.items);
      setTotal(res.data.total);
      setTotalPages(res.data.totalPages);
    } catch (err) {
      setError(apiError(err, "Couldn't load returns."));
    } finally {
      setLoading(false);
    }
  }, [base, page, locationId, isSale]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const toggle = async (r: Row) => {
    if (open === r.id) return setOpen(null);
    setOpen(r.id);
    if (details[r.id]) return;
    try {
      const res = await api.get(`${base}/${r.id}`);
      const d = isSale ? res.data.saleReturn : res.data.purchaseReturn;
      setDetails((m) => ({ ...m, [r.id]: { items: d.items, refunds: d.refunds ?? [] } }));
    } catch (err) {
      setError(apiError(err, "Couldn't load the return."));
    }
  };

  const settle = async (r: Row, resolution: "REFUND" | "CREDIT_NOTE") => {
    setBusy(r.id);
    setError(null);
    try {
      await api.post(`${base}/${r.id}/complete`, { resolution });
      onChanged(`${r.number} settled as ${RESOLUTION[resolution].toLowerCase()}.`);
      setDetails((m) => {
        const next = { ...m };
        delete next[r.id];
        return next;
      });
      await load();
    } catch (err) {
      setError(apiError(err, "Couldn't settle the return."));
    } finally {
      setBusy(null);
    }
  };

  const remove = async (r: Row) => {
    setBusy(r.id);
    setError(null);
    try {
      await api.post(`${base}/${r.id}/void`, {});
      setConfirm(null);
      onChanged(`${r.number} deleted — stock and money are back as they were.`);
      await load();
    } catch (err) {
      setError(apiError(err, "Couldn't delete the return."));
      setConfirm(null);
    } finally {
      setBusy(null);
    }
  };

  const statusBadge = (r: Row) => {
    if (r.status === "PENDING")
      return <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">To settle</span>;
    return (
      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
        {r.resolution ? RESOLUTION[r.resolution] ?? r.resolution : "Done"}
      </span>
    );
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      {error && <div className="m-4 rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-600 font-medium">{error}</div>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-100 bg-slate-50/50 text-left text-xs font-semibold uppercase tracking-wider text-slate-400">
              <th className="py-3 px-4">Date</th>
              <th className="py-3 px-4">Return No.</th>
              <th className="py-3 px-4">{isSale ? "Invoice No." : "Bill No."}</th>
              <th className="py-3 px-4">Party</th>
              <th className="py-3 px-4">Settled As</th>
              <th className="py-3 px-4">Reason</th>
              <th className="py-3 px-4">Amount</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={8} className="py-16 text-center text-sm text-slate-400">Loading returns...</td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-16 text-center text-sm text-slate-400">
                  <Undo2 className="mx-auto mb-2 h-6 w-6 text-slate-300" />
                  No returns yet. Use the return button on {isSale ? "an invoice" : "a bill"} to add one.
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const d = details[r.id];
                return (
                  <React.Fragment key={r.id}>
                    <tr onClick={() => toggle(r)} className="hover:bg-slate-50/80 transition-colors text-slate-700 cursor-pointer">
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap">{String(r.returnDate).slice(0, 10)}</td>
                      <td className="py-3 px-4 font-semibold text-slate-800 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          <ChevronDown className={`h-3.5 w-3.5 text-slate-400 transition-transform ${open === r.id ? "rotate-180" : ""}`} />
                          {r.number}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{(isSale ? r.invoiceNumber : r.supplierInvoiceNumber || r.purchaseNumber) ?? "—"}</td>
                      <td className="py-3 px-4">{(isSale ? r.customerName : r.partyName) ?? <span className="text-xs italic text-slate-400">Walk-in</span>}</td>
                      <td className="py-3 px-4">{statusBadge(r)}</td>
                      <td className="py-3 px-4 text-xs text-slate-500 max-w-[12rem] truncate">{r.reason ?? "—"}</td>
                      <td className="py-3 px-4 font-bold text-slate-800 whitespace-nowrap">{money(r.grandTotal)}</td>
                      <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          {canManage && !isSale && r.status === "PENDING" && (
                            <>
                              <button
                                type="button"
                                disabled={busy === r.id}
                                onClick={() => settle(r, "REFUND")}
                                className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:border-[#044d73] hover:text-[#044d73] disabled:opacity-50"
                              >
                                Refund
                              </button>
                              <button
                                type="button"
                                disabled={busy === r.id}
                                onClick={() => settle(r, "CREDIT_NOTE")}
                                className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:border-[#044d73] hover:text-[#044d73] disabled:opacity-50 whitespace-nowrap"
                              >
                                Credit note
                              </button>
                            </>
                          )}
                          {canManage && (
                            <button
                              type="button"
                              title="Delete return"
                              disabled={busy === r.id}
                              onClick={() => setConfirm(r)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors disabled:opacity-50"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    {open === r.id && (
                      <tr className="bg-slate-50/60">
                        <td colSpan={8} className="px-4 sm:px-8 py-3">
                          {!d ? (
                            <p className="text-xs text-slate-400">Loading items...</p>
                          ) : (
                            <div className="flex flex-col gap-1.5">
                              {d.items.map((i) => (
                                <div key={i.id} className="flex flex-wrap items-center gap-2 text-xs">
                                  <span className="font-medium text-slate-800">{i.displayName}</span>
                                  {i.lotNumber && <span className="rounded bg-[#044d73]/10 px-1.5 text-[10px] font-semibold text-[#044d73]">B: {i.lotNumber}</span>}
                                  <span className="text-slate-500">× {i.quantity}</span>
                                  {i.condition && (
                                    <span className={i.condition === "DAMAGED" ? "text-red-600" : "text-emerald-700"}>
                                      {i.condition === "DAMAGED" ? "Damaged (not restocked)" : "Back in stock"}
                                    </span>
                                  )}
                                  <span className="ml-auto font-semibold text-slate-700">{money(i.lineTotal)}</span>
                                </div>
                              ))}
                              {d.refunds
                                .filter((p) => p.status === "POSTED")
                                .map((p, k) => (
                                  <p key={k} className="text-[11px] text-slate-500">
                                    Refund {money(p.amount)} by {p.method.replace("_", " ").toLowerCase()}
                                  </p>
                                ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {total > 0 && (
        <div className="flex flex-col gap-4 items-center justify-between border-t border-slate-100 bg-white px-6 py-4 sm:flex-row">
          <span className="text-xs text-slate-400">
            Page {page} of {totalPages} · {total} return{total !== 1 ? "s" : ""}
          </span>
          {totalPages > 1 && (
            <div className="flex items-center gap-1">
              <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="w-8 h-8 flex items-center justify-center rounded-lg border border-slate-200 text-slate-500 disabled:opacity-30">
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="w-8 h-8 flex items-center justify-center rounded-lg border border-slate-200 text-slate-500 disabled:opacity-30">
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {confirm && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white border border-slate-200 w-full max-w-sm rounded-xl shadow-xl overflow-hidden">
            <div className="flex flex-col items-center text-center gap-3 p-5 sm:p-6 border-b border-slate-100">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-50">
                <Trash2 className="h-6 w-6 text-red-500" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">Delete {confirm.number}?</h3>
                <p className="text-sm text-slate-500 mt-1">
                  {isSale
                    ? "The returned items come off stock again and the refund or store credit is cancelled."
                    : "The goods go back into stock and the refund or credit note is cancelled."}
                </p>
              </div>
            </div>
            <div className="flex gap-3 p-6">
              <button onClick={() => setConfirm(null)} disabled={busy !== null} className="flex-1 bg-slate-50 border border-slate-200 text-slate-600 font-medium text-sm py-2.5 rounded-lg disabled:opacity-50">
                Cancel
              </button>
              <button onClick={() => remove(confirm)} disabled={busy !== null} className="flex-1 bg-red-500 text-white font-semibold text-sm py-2.5 rounded-lg disabled:opacity-50">
                {busy ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
