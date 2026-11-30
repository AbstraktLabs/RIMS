"use client";

import { ScanBarcode } from "lucide-react";
import { FilterSelect, SearchInput } from "@/components/ui/form";
import { EmptyState, PageHeader, StatusBadge } from "@/components/ui/primitives";
import { DataTable, Pagination, TableCard } from "@/components/ui/table";
import { useList } from "@/lib/client/hooks";

interface SerialRow {
  id: string;
  serialNumber: string;
  status: string;
  variantId: string;
  displayName: string;
  sku: string;
  locationName: string | null;
  warrantyEndsOn: string | null;
  updatedAt: string;
}

export default function SerialsPage() {
  const list = useList<SerialRow, { search: string; status: string }>("/api/inventory/serials", {
    search: "",
    status: "",
  });
  const { filters: f, set } = list;

  return (
    <div>
      <PageHeader
        title="Serials & IMEI"
        subtitle="Track individual units by serial number or IMEI for sales and warranty"
      />
      <TableCard
        toolbar={
          <>
            <SearchInput
              className="w-full sm:w-72"
              value={f.search}
              onChange={(v) => set("search", v)}
              placeholder="Search serial / IMEI or product…"
            />
            <FilterSelect
              label="Status"
              value={f.status}
              onChange={(v) => set("status", v)}
              options={[
                { value: "", label: "All statuses" },
                { value: "IN_STOCK", label: "In stock" },
                { value: "SOLD", label: "Sold" },
                { value: "RETURNED", label: "Returned" },
                { value: "WRITTEN_OFF", label: "Written off" },
              ]}
            />
          </>
        }
      >
        <DataTable
          rows={list.data?.items}
          loading={list.loading}
          error={list.error}
          onRetry={list.reload}
          rowKey={(r) => r.id}
          empty={
            <EmptyState
              icon={ScanBarcode}
              title="No serial numbers yet"
              description="Enable serial tracking on a product in Inventory, then record serials on purchases."
            />
          }
          columns={[
            {
              key: "sn",
              header: "Serial / IMEI",
              cell: (r) => <span className="font-mono text-xs font-semibold text-slate-900">{r.serialNumber}</span>,
            },
            {
              key: "prod",
              header: "Product",
              cell: (r) => (
                <div>
                  <div className="font-medium text-slate-800">{r.displayName}</div>
                  <div className="text-[11px] text-slate-400">{r.sku}</div>
                </div>
              ),
            },
            {
              key: "loc",
              header: "Location",
              hideBelow: "md",
              cell: (r) => r.locationName ?? "—",
            },
            {
              key: "st",
              header: "Status",
              cell: (r) => <StatusBadge status={r.status} />,
            },
            {
              key: "dt",
              header: "Updated",
              hideBelow: "lg",
              cell: (r) =>
                new Date(r.updatedAt).toLocaleDateString(undefined, {
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                }),
            },
          ]}
          footer={
            list.data && (
              <Pagination
                page={list.page}
                totalPages={list.data.totalPages}
                total={list.data.total}
                onPage={list.setPage}
              />
            )
          }
        />
      </TableCard>
    </div>
  );
}
