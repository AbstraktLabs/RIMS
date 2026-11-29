import { sql } from "drizzle-orm";
import type { z } from "zod";
import { db } from "@/db";
import { organizations, users } from "@/db/schema";
import { createTenantDefaults } from "@/db/tenant-defaults";
import { hashPassword } from "@/lib/auth/password";
import { conflict } from "@/lib/errors";
import type { createOrganizationSchema } from "@/lib/validation/auth";

// Businesses are created by the platform super admin (there is no public
// sign-up): the business, its default location and settings, and the owner's
// login, which the owner can change after signing in.

type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "store"
  );
}

// Sensible starting toggles per business type — all editable in Settings.
const FEATURE_PRESETS: Record<CreateOrganizationInput["businessType"], Record<string, boolean>> = {
  GROCERY: { enableBatchTracking: true, enableExpiryTracking: true, enableVariants: true },
  FOOD: { enableBatchTracking: true, enableExpiryTracking: true, enableVariants: true },
  COSMETICS: { enableBatchTracking: true, enableExpiryTracking: true, enableVariants: true },
  FASHION: { enableVariants: true },
  ELECTRONICS: { enableSerialTracking: true, enableVariants: true },
  CONVENIENCE: { enableVariants: true, enableExpiryTracking: true, enableBatchTracking: true },
  GENERAL: { enableVariants: true },
  OTHER: { enableVariants: true },
};

export async function createOrganization(input: CreateOrganizationInput) {
  const existing = await db.query.users.findFirst({
    where: sql`lower(${users.email}) = ${input.email}`,
    columns: { id: true },
  });
  if (existing) throw conflict("An account with this email already exists");

  const trialDays = input.trialDays ?? Number(process.env.TRIAL_DAYS ?? 14);
  const base = slugify(input.businessName);

  return db.transaction(async (tx) => {
    // find a free slug: base, base-2, base-3 …
    const taken = await tx
      .select({ slug: organizations.slug })
      .from(organizations)
      .where(sql`${organizations.slug} = ${base} or ${organizations.slug} like ${base + "-%"}`);
    const takenSet = new Set(taken.map((t) => t.slug));
    let slug = base;
    for (let i = 2; takenSet.has(slug); i++) slug = `${base}-${i}`;

    const [org] = await tx
      .insert(organizations)
      .values({
        name: input.businessName,
        slug,
        businessType: input.businessType,
        status: input.status,
        trialEndsAt: input.status === "TRIAL" ? new Date(Date.now() + trialDays * 86_400_000) : null,
        email: input.email,
        phone: input.phone ?? null,
      })
      .returning({ id: organizations.id, name: organizations.name, slug: organizations.slug });

    await createTenantDefaults(tx, {
      organizationId: org.id,
      settings: {
        ...FEATURE_PRESETS[input.businessType],
        ...(input.currencyCode && { currencyCode: input.currencyCode }),
        ...(input.currencySymbol && { currencySymbol: input.currencySymbol }),
        ...(input.locale && { locale: input.locale }),
        ...(input.timezone && { timezone: input.timezone }),
        ...(input.calendarSystem && { calendarSystem: input.calendarSystem }),
        ...(input.taxLabel && { taxLabel: input.taxLabel }),
      },
      defaultTaxRate:
        input.defaultTaxRate !== undefined && input.defaultTaxRate > 0
          ? { name: `${input.taxLabel ?? "VAT"} ${input.defaultTaxRate}%`, rate: String(input.defaultTaxRate) }
          : undefined,
    });

    const [user] = await tx
      .insert(users)
      .values({
        organizationId: org.id,
        name: input.ownerName,
        email: input.email,
        phone: input.phone ?? null,
        passwordHash: await hashPassword(input.password),
        isOwner: true,
        emailVerified: true,
      })
      .returning({ id: users.id });

    return { organization: org, owner: { id: user.id, email: input.email } };
  });
}
