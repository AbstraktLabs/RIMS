import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { financeCategories, financeEntries, productVariants, products, purchaseItems, purchaseReturns, purchases } from "@/db/schema";
import type { AuthContext } from "@/lib/api/handler";
import { num, round2 } from "@/lib/num";
import { isoDate, money, nullableText, uuid } from "@/lib/validation/common";
import { resolveLocationId } from "../_shared/tenant";
import {
  createFinanceCategory,
  createFinanceEntry,
  deleteFinanceCategory,
  deleteFinanceEntry,
  listFinanceEntries,
  updateFinanceEntry,
} from "./entries";

// The pharmacy-style Expense screen, backed by finance entries of kind EXPENSE.

export const expenseSchema = z.object({
  categoryId: uuid.nullable().optional(),
  description: z.string().trim().min(1).max(255),
  note: nullableText(2000),
  amount: money.refine((n) => n > 0, "Amount must be greater than zero"),
  expenseDate: isoDate,
});
export const expenseQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(8),
  categoryId: z.union([uuid, z.literal("__inventory")]).optional(),
  startDate: isoDate.optional(),
  endDate: isoDate.optional(),
});
export const expenseCategorySchema = z.object({ name: z.string().trim().min(1).max(150) });

type Entry = Awaited<ReturnType<typeof createFinanceEntry>>["entry"];
const toExpense = (e: Entry | Awaited<ReturnType<typeof listFinanceEntries>>["items"][number]) => ({
  id: e.id,
  categoryId: e.categoryId,
  description: e.description,
  note: e.note,
  amount: e.amount.toFixed(2),
  expenseDate: e.entryDate,
  category: e.categoryId ? { id: e.categoryId, name: e.categoryName ?? "" } : null,
});

export async function listExpenseCategories(auth: AuthContext) {
  const rows = await db
    .select({ id: financeCategories.id, name: financeCategories.name })
    .from(financeCategories)
    .where(
      and(
        eq(financeCategories.organizationId, auth.organizationId),
        eq(financeCategories.kind, "EXPENSE"),
        eq(financeCategories.isActive, true),
      ),
    )
    .orderBy(asc(financeCategories.name));
  return { expenseCategories: rows };
}

export async function createExpenseCategory(auth: AuthContext, name: string) {
  const [existing] = await db
    .select({ id: financeCategories.id, name: financeCategories.name, isActive: financeCategories.isActive })
    .from(financeCategories)
    .where(
      and(
        eq(financeCategories.organizationId, auth.organizationId),
        eq(financeCategories.kind, "EXPENSE"),
        sql`lower(${financeCategories.name}) = lower(${name})`,
      ),
    );
  if (existing) {
    if (!existing.isActive) await db.update(financeCategories).set({ isActive: true }).where(eq(financeCategories.id, existing.id));
    return { expenseCategory: { id: existing.id, name: existing.name } };
  }
  const { category } = await createFinanceCategory(auth, { kind: "EXPENSE", name });
  return { expenseCategory: { id: category.id, name: category.name } };
}

export const deleteExpenseCategory = deleteFinanceCategory;

async function listInventorySpend(auth: AuthContext, q: z.infer<typeof expenseQuery>) {
  const locationId = await resolveLocationId(db, auth);
  const returnedSql = sql`coalesce((select sum(r.grand_total) from ${purchaseReturns} r where r.purchase_id = ${purchases.id} and r.status <> 'VOID' and (r.resolution is null or r.resolution <> 'REPLACEMENT')), 0)`;
  const netPurchaseSql = sql`greatest(${purchases.grandTotal} - ${returnedSql}, 0)`;
  const rows = await db
    .select({
      id: purchases.id,
      number: purchases.number,
      supplierInvoiceNumber: purchases.supplierInvoiceNumber,
      purchaseDate: purchases.purchaseDate,
      netTotal: netPurchaseSql,
      note: purchases.note,
    })
    .from(purchases)
    .where(
      and(
        eq(purchases.organizationId, auth.organizationId),
        eq(purchases.locationId, locationId),
        eq(purchases.status, "POSTED"),
        sql`${netPurchaseSql} > 0`,
        q.startDate ? gte(purchases.purchaseDate, q.startDate) : undefined,
        q.endDate ? lte(purchases.purchaseDate, q.endDate) : undefined,
      ),
    )
    .orderBy(desc(purchases.purchaseDate), desc(purchases.createdAt));

  if (!rows.length) return [];
  const itemRows = await db
    .select({ purchaseId: purchaseItems.purchaseId, name: products.name })
    .from(purchaseItems)
    .innerJoin(productVariants, eq(productVariants.id, purchaseItems.variantId))
    .innerJoin(products, eq(products.id, productVariants.productId))
    .where(inArray(purchaseItems.purchaseId, rows.map((r) => r.id)))
    .orderBy(asc(purchaseItems.position), asc(purchaseItems.id));

  const namesByPurchase = new Map<string, string[]>();
  for (const it of itemRows) {
    const list = namesByPurchase.get(it.purchaseId) ?? [];
    list.push(it.name);
    namesByPurchase.set(it.purchaseId, list);
  }

  return rows.map((p) => {
    const names = namesByPurchase.get(p.id) ?? [];
    const shown = names.slice(0, 3).join(", ");
    const extra = names.length > 3 ? ` +${names.length - 3} more` : "";
    const inv = p.supplierInvoiceNumber || p.number;
    return {
      id: `purchase:${p.id}`,
      categoryId: null as string | null,
      description: `Purchase (Invoice ${inv})${shown ? ` — ${shown}${extra}` : ""}`,
      note: p.note,
      amount: num(p.netTotal as string).toFixed(2),
      expenseDate: p.purchaseDate,
      category: { id: "__inventory", name: "Inventory" },
      source: "inventory" as const,
    };
  });
}

async function expenseStats(auth: AuthContext) {
  const locationId = await resolveLocationId(db, auth);
  const [[m], [inv]] = await Promise.all([
    db
      .select({
        count: sql<number>`count(*)::int`,
        amount: sql<string>`coalesce(sum(${financeEntries.amount}), 0)`,
      })
      .from(financeEntries)
      .where(
        and(
          eq(financeEntries.organizationId, auth.organizationId),
          eq(financeEntries.locationId, locationId),
          eq(financeEntries.kind, "EXPENSE"),
        ),
      ),
    db
      .select({
        count: sql<number>`count(*) filter (where greatest(${purchases.grandTotal} - coalesce((select sum(r.grand_total) from ${purchaseReturns} r where r.purchase_id = ${purchases.id} and r.status <> 'VOID' and (r.resolution is null or r.resolution <> 'REPLACEMENT')), 0), 0) > 0)::int`,
        amount: sql<string>`coalesce(sum(greatest(${purchases.grandTotal} - coalesce((select sum(r.grand_total) from ${purchaseReturns} r where r.purchase_id = ${purchases.id} and r.status <> 'VOID' and (r.resolution is null or r.resolution <> 'REPLACEMENT')), 0), 0)), 0)`,
      })
      .from(purchases)
      .where(
        and(
          eq(purchases.organizationId, auth.organizationId),
          eq(purchases.locationId, locationId),
          eq(purchases.status, "POSTED"),
        ),
      ),
  ]);
  const manualAmount = round2(num(m.amount));
  const inventoryAmount = round2(num(inv.amount));
  return {
    totalCount: m.count + inv.count,
    totalAmount: round2(manualAmount + inventoryAmount),
    manualCount: m.count,
    manualAmount,
    inventoryCount: inv.count,
    inventoryAmount,
  };
}

export async function listExpenses(auth: AuthContext, q: z.infer<typeof expenseQuery>) {
  const wantManual = q.categoryId !== "__inventory";
  const wantInventory = !q.categoryId || q.categoryId === "__inventory";

  const [manualRes, invRows, stats] = await Promise.all([
    wantManual
      ? listFinanceEntries(auth, {
          kind: "EXPENSE",
          categoryId: q.categoryId,
          from: q.startDate,
          to: q.endDate,
          page: 1,
          limit: 500,
        } as Parameters<typeof listFinanceEntries>[1])
      : Promise.resolve({ items: [] }),
    wantInventory ? listInventorySpend(auth, q) : Promise.resolve([]),
    expenseStats(auth),
  ]);

  const combined = [
    ...manualRes.items.map((e) => ({ ...toExpense(e), source: "manual" as const })),
    ...invRows,
  ].sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));

  const total = combined.length;
  const start = (q.page - 1) * q.limit;
  return {
    expenses: combined.slice(start, start + q.limit),
    stats,
    pagination: { page: q.page, limit: q.limit, total, totalPages: Math.max(1, Math.ceil(total / q.limit)) },
  };
}

const toEntry = (v: z.infer<typeof expenseSchema>) => ({
  kind: "EXPENSE" as const,
  categoryId: v.categoryId ?? null,
  description: v.description,
  note: v.note ?? null,
  amount: v.amount,
  entryDate: v.expenseDate,
});

export async function createExpense(auth: AuthContext, v: z.infer<typeof expenseSchema>) {
  const { entry } = await createFinanceEntry(auth, { ...toEntry(v), method: "CASH", referenceNumber: null });
  return { expense: toExpense(entry) };
}

export async function updateExpense(auth: AuthContext, id: string, v: z.infer<typeof expenseSchema>) {
  const { entry } = await updateFinanceEntry(auth, id, toEntry(v));
  return { expense: toExpense(entry) };
}

export const deleteExpense = deleteFinanceEntry;
