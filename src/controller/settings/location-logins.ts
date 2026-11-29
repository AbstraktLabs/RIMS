import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { db, type Tx } from "@/db";
import { locations, refreshTokens, roles, userLocations, users } from "@/db/schema";
import type { AuthContext } from "@/lib/api/handler";
import { hashPassword } from "@/lib/auth/password";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { SYSTEM_ROLES } from "@/lib/permissions/catalog";
import type { locationLoginSchema } from "@/lib/validation/settings";
import { qcol } from "../_shared/sql";

// Every location can have its own login. Signing in with it opens that location
// only, as a Manager. The owner sets it when adding the location (or later from
// Settings → Locations); a manager who wants another location signs in with that
// location's login from the location switcher.

type LoginInput = z.infer<typeof locationLoginSchema>;

async function managerRoleId(tx: Tx) {
  const [r] = await tx
    .select({ id: roles.id })
    .from(roles)
    .where(and(isNull(roles.organizationId), eq(roles.name, SYSTEM_ROLES.MANAGER)));
  if (!r) throw new Error("Manager role is missing — run pnpm db:seed");
  return r.id;
}

/** Create or update a location's login inside the caller's transaction. */
export async function saveLocationLogin(tx: Tx, organizationId: string, locationId: string, input: LoginInput) {
  const loc = await tx.query.locations.findFirst({
    where: and(eq(locations.id, locationId), eq(locations.organizationId, organizationId)),
    columns: { id: true, name: true },
  });
  if (!loc) throw notFound("Location");

  const existing = await tx.query.users.findFirst({
    where: and(eq(users.organizationId, organizationId), eq(users.loginForLocationId, locationId)),
    columns: { id: true },
  });
  const clash = await tx.query.users.findFirst({
    where: sql`lower(${users.email}) = ${input.email}`,
    columns: { id: true },
  });
  if (clash && clash.id !== existing?.id) throw conflict("Another account already uses this email");

  const name = input.name ?? `${loc.name} login`;
  let userId: string;
  if (existing) {
    userId = existing.id;
    await tx
      .update(users)
      .set({
        name,
        email: input.email,
        isActive: true,
        ...(input.password && { passwordHash: await hashPassword(input.password) }),
      })
      .where(eq(users.id, userId));
    // a new password signs the old one out everywhere
    if (input.password) {
      await tx
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));
    }
  } else {
    if (!input.password) throw badRequest("Enter a password for this location's login");
    const [u] = await tx
      .insert(users)
      .values({
        organizationId,
        name,
        email: input.email,
        passwordHash: await hashPassword(input.password),
        loginForLocationId: locationId,
        emailVerified: true,
      })
      .returning({ id: users.id });
    userId = u.id;
  }

  // the login reaches this location only, as a Manager
  await tx.delete(userLocations).where(eq(userLocations.userId, userId));
  await tx.insert(userLocations).values({ organizationId, userId, locationId, roleId: await managerRoleId(tx) });
  return { login: { userId, name, email: input.email } };
}

export async function setLocationLogin(auth: AuthContext, locationId: string, input: LoginInput) {
  return db.transaction((tx) => saveLocationLogin(tx, auth.organizationId, locationId, input));
}

/**
 * Every active location of the business, for the location switcher: the ones
 * this user can open directly, and the ones that need that location's login.
 */
export async function switchableLocations(auth: AuthContext) {
  const rows = await db
    .select({
      id: locations.id,
      name: locations.name,
      isDefault: locations.isDefault,
      hasLogin: sql<boolean>`exists (select 1 from ${users} u where u.login_for_location_id = ${qcol(locations.id)} and u.is_active)`,
      assigned: sql<boolean>`exists (select 1 from ${userLocations} ul where ul.location_id = ${qcol(locations.id)} and ul.user_id = ${auth.userId})`,
    })
    .from(locations)
    .where(and(eq(locations.organizationId, auth.organizationId), eq(locations.isActive, true)))
    .orderBy(sql`${locations.isDefault} desc`, asc(locations.name));
  return {
    items: rows.map(({ assigned, ...r }) => ({ ...r, needsLogin: !auth.isOwner && !assigned })),
  };
}
