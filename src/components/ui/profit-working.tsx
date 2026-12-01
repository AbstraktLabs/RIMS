"use client";

import { AlertTriangle, Calculator } from "lucide-react";

/** The parts of the profit figure, as returned by the dashboard and analytics stats. */
export interface ProfitWorkingData {
  costOfGoods: number;
  expenses: number;
  writeOffs: number;
  purchases: number;
  stockValue?: number; // only for people who may see costs
  noCostSales: { lines: number; revenue: number };
  noCostStockItems: number;
}

function Term({ sign, label, value, tone = "text-slate-800" }: { sign?: string; label: string; value: string; tone?: string }) {
  return (
    <div className="flex items-baseline gap-2">
      {sign && <span className="text-lg font-bold text-slate-300">{sign}</span>}
      <div className="min-w-0">
        <p className="text-[11px] font-medium text-slate-400">{label}</p>
        <p className={`text-sm font-bold whitespace-nowrap ${tone}`}>{value}</p>
      </div>
    </div>
  );
}

/**
 * Shows how Net Profit is reached, so it can be checked against the money
 * spent: purchases only count once the items are sold, and anything sold
 * without a recorded cost counts in full as profit.
 */
export function ProfitWorking({
  sales,
  netProfit,
  working,
  money,
}: {
  sales: number;
  netProfit: number;
  working: ProfitWorkingData;
  money: (n: number) => string;
}) {
  const { costOfGoods, expenses, writeOffs, purchases, stockValue, noCostSales, noCostStockItems } = working;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <div className="h-7 w-7 shrink-0 rounded-lg bg-[#044d73]/10 text-[#044d73] flex items-center justify-center">
          <Calculator className="h-4 w-4" />
        </div>
        <h3 className="text-sm font-bold text-slate-900">How Net Profit is worked out</h3>
      </div>

      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <Term label="Sales (excl. tax, after returns)" value={money(sales)} />
        <Term sign="−" label="Cost of items sold" value={money(costOfGoods)} />
        <Term sign="−" label="Expenses" value={money(expenses)} />
        {writeOffs > 0 && <Term sign="−" label="Stock written off" value={money(writeOffs)} />}
        <Term sign="=" label="Net profit" value={money(netProfit)} tone={netProfit >= 0 ? "text-emerald-600" : "text-rose-600"} />
      </div>

      <p className="text-xs leading-relaxed text-slate-500">
        Purchases aren&apos;t taken off when you buy. An item&apos;s cost is counted only when it&apos;s sold, so stock that&apos;s
        still on the shelf isn&apos;t a loss.
        {purchases > 0 && (
          <>
            {" "}In this period you bought <b className="text-slate-700">{money(purchases)}</b> of stock, and the items
            you sold cost <b className="text-slate-700">{money(costOfGoods)}</b>.
          </>
        )}
        {stockValue !== undefined && (
          <>
            {" "}Stock on hand now is worth <b className="text-slate-700">{money(stockValue)}</b> at cost.
          </>
        )}
      </p>

      {(noCostSales.lines > 0 || noCostStockItems > 0) && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs leading-relaxed text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            {noCostSales.lines > 0 && (
              <>
                {noCostSales.lines} sold {noCostSales.lines === 1 ? "line has" : "lines have"} no cost recorded, so {noCostSales.lines === 1 ? "its" : "their"} full{" "}
                {money(noCostSales.revenue)} counts as profit.{" "}
              </>
            )}
            {noCostStockItems > 0 && (
              <>
                {noCostStockItems} {noCostStockItems === 1 ? "item is" : "items are"} in stock with no cost.{" "}
              </>
            )}
            This happens when an item is sold before its purchase is entered, or bought at a rate of 0. Enter purchases
            before selling, with the price you paid.
          </p>
        </div>
      )}
    </div>
  );
}
