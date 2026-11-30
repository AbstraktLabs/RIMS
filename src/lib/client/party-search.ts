"use client";

import { useEffect, useState } from "react";
import { api } from "./http";

/**
 * Party pickers preload only the first page of parties. While the user types,
 * this also asks the server, so a shop with hundreds of customers or suppliers
 * can still find every one of them.
 */
export function usePartySearch<T>(query: string, type: "CUSTOMER" | "SUPPLIER"): T[] {
  const [found, setFound] = useState<{ q: string; items: T[] }>({ q: "", items: [] });
  const q = query.trim();
  useEffect(() => {
    if (!q) return;
    let live = true;
    const timer = setTimeout(() => {
      api
        .get("/api/parties", { params: { type, status: "active", search: q, limit: 20 } })
        .then((r) => {
          if (!live) return;
          const items = (r.data.items as Array<Record<string, unknown>>).map((p) => ({ ...p, panVatNumber: p.taxId, status: p.isActive }) as T);
          setFound({ q, items });
        })
        .catch(() => undefined);
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q, type]);
  return q && found.q === q ? found.items : [];
}
