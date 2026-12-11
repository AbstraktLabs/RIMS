import { and, eq } from "drizzle-orm";
import { db, type DbOrTx } from "@/db";
import { locations, organizationSettings, userLocations } from "@/db/schema";
import type { AuthContext } from "@/lib/api/handler";
import { cached, cacheKeys } from "@/lib/cache";
import { badRequest, forbidden, notFound } from "@/lib/errors";

export type OrgSettings = typeof organizationSettings.$inferSelect;

export async function getSettings(tx: DbOrTx, organizationId: string): Promise<OrgSettings> {
  const load = async () => {
    const settings = await tx.query.organizationSettings.findFirst({
      where: eq(organizationSettings.organizationId, organizationId),
    });
    if (!settings) throw notFound("Business settings");
    return settings;
  };
  if (tx !== db) return load();
  const s = await cached(cacheKeys.orgSettings(organizationId), 60, load);
  return { ...s, updatedAt: new Date(s.updatedAt) };
}

/**
 * Decide which location an operation applies to.
 * - An explicit locationId must belong to the tenant and be accessible to the user.
 * - Otherwise the session's active location, falling back to the default location.
 */
export async function resolveLocationId(
  tx: DbOrTx,
  auth: AuthContext,
  requested?: string | null,
): Promise<string> {
  const id = requested ?? auth.locationId;

  if (id) {
    const loadLoc = async () => {
      const row = await tx.query.locations.findFirst({
        where: and(eq(locations.id, id), eq(locations.organizationId, auth.organizationId)),
        columns: { id: true, isActive: true },
      });
      return row ?? null;
    };
    const loc = tx === db ? await cached(cacheKeys.location(auth.organizationId, id), 30, loadLoc) : await loadLoc();
    if (!loc) throw notFound("Location");
    if (!loc.isActive) throw badRequest("This location is inactive");
    if (!auth.isOwner && id !== auth.locationId) {
      const assigned = await tx.query.userLocations.findFirst({
        where: and(eq(userLocations.userId, auth.userId), eq(userLocations.locationId, id)),
        columns: { id: true },
      });
      if (!assigned) throw forbidden("You do not have access to this location");
    }
    return loc.id;
  }

  const loadDef = async () => {
    const row = await tx.query.locations.findFirst({
      where: and(eq(locations.organizationId, auth.organizationId), eq(locations.isDefault, true)),
      columns: { id: true },
    });
    return row?.id ?? null;
  };
  const defId = tx === db ? await cached(cacheKeys.defaultLocation(auth.organizationId), 30, loadDef) : await loadDef();
  if (!defId) throw badRequest("No location available");
  return defId;
}

/**
 * For list/report endpoints: owners may ask for "all" locations (undefined
 * result), other users are limited to their active location.
 */
export async function resolveLocationFilter(
  tx: DbOrTx,
  auth: AuthContext,
  requested?: string | null,
): Promise<string | undefined> {
  const wantsAll = !requested || requested === "all";
  if (auth.isOwner && wantsAll) return undefined;
  return resolveLocationId(tx, auth, wantsAll ? undefined : requested);
}
