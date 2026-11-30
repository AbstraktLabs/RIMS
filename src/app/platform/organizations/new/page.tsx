"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2 } from "lucide-react";
import { Field, FormGrid, Input, PasswordInput, Select } from "@/components/ui/form";
import { Alert, Button, Card, CardHeader, PageHeader } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { post } from "@/lib/client/api";
import { useAction } from "@/lib/client/hooks";

// The only way a business gets onto Retail IMS: the platform admin adds it here,
// with the owner's first login. The owner can change their password after signing in.

const TYPES = [
  ["GROCERY", "Grocery / supermarket"],
  ["FASHION", "Fashion & apparel"],
  ["ELECTRONICS", "Electronics & mobiles"],
  ["COSMETICS", "Cosmetics & beauty"],
  ["CONVENIENCE", "Convenience store"],
  ["FOOD", "Food & bakery"],
  ["GENERAL", "General retail"],
  ["OTHER", "Other"],
];

const TIMEZONES = ["Asia/Kathmandu", "Asia/Kolkata", "Asia/Dhaka", "Asia/Dubai", "UTC"];

export default function NewOrganizationPage() {
  const router = useRouter();
  const toast = useToast();
  const { busy, error, fieldErrors, run } = useAction();
  const [f, setF] = useState({
    businessName: "",
    businessType: "GENERAL",
    ownerName: "",
    email: "",
    phone: "",
    password: "",
    status: "TRIAL",
    trialDays: "14",
    currencyCode: "NPR",
    currencySymbol: "Rs.",
    calendarSystem: "AD",
    timezone: "Asia/Kathmandu",
    taxLabel: "VAT",
    defaultTaxRate: "13",
  });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const r = await post<{ organization: { id: string; name: string } }>("/api/platform/organizations", {
        ...f,
        phone: f.phone.trim() || undefined,
        trialDays: f.status === "TRIAL" && f.trialDays ? Number(f.trialDays) : undefined,
        defaultTaxRate: f.defaultTaxRate === "" ? undefined : Number(f.defaultTaxRate),
      });
      toast(`${r.organization.name} added`);
      router.push(`/platform/organizations/${r.organization.id}`);
    });
  };

  return (
    <div>
      <PageHeader back={{ href: "/platform", label: "Businesses" }} title="Add business" subtitle="Creates the business, its first location and the owner's login" />
      <form onSubmit={submit} className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Business" />
          <FormGrid>
            <Field label="Business name" required error={fieldErrors.businessName}>
              <Input required value={f.businessName} onChange={set("businessName")} placeholder="e.g. Himalaya Mart" />
            </Field>
            <Field label="Business type" hint="Sets starting options they can change later">
              <Select value={f.businessType} onChange={set("businessType")}>
                {TYPES.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Start as">
              <Select value={f.status} onChange={set("status")}>
                <option value="TRIAL">Free trial</option>
                <option value="ACTIVE">Active (paid)</option>
              </Select>
            </Field>
            {f.status === "TRIAL" && (
              <Field label="Trial length (days)" error={fieldErrors.trialDays}>
                <Input type="number" min={1} max={365} value={f.trialDays} onChange={set("trialDays")} />
              </Field>
            )}
          </FormGrid>
          <details className="mt-4 rounded-xl border border-slate-200 px-4 py-3">
            <summary className="cursor-pointer text-xs font-semibold text-slate-600">Currency, tax, calendar & time zone</summary>
            <div className="mt-3">
              <FormGrid cols={3}>
                <Field label="Currency code">
                  <Input value={f.currencyCode} maxLength={3} onChange={set("currencyCode")} />
                </Field>
                <Field label="Symbol">
                  <Input value={f.currencySymbol} onChange={set("currencySymbol")} />
                </Field>
                <Field label="Calendar">
                  <Select value={f.calendarSystem} onChange={set("calendarSystem")}>
                    <option value="AD">Gregorian (AD)</option>
                    <option value="BS">Bikram Sambat (BS)</option>
                  </Select>
                </Field>
                <Field label="Tax name">
                  <Input value={f.taxLabel} onChange={set("taxLabel")} />
                </Field>
                <Field label="Default tax %">
                  <Input type="number" min={0} max={100} step="any" value={f.defaultTaxRate} onChange={set("defaultTaxRate")} />
                </Field>
                <Field label="Time zone">
                  <Select value={f.timezone} onChange={set("timezone")}>
                    {TIMEZONES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </Select>
                </Field>
              </FormGrid>
            </div>
          </details>
        </Card>

        <Card>
          <CardHeader title="Owner login" subtitle="Share these with the owner; they can change the password after signing in" />
          <FormGrid>
            <Field label="Owner name" required error={fieldErrors.ownerName}>
              <Input required value={f.ownerName} onChange={set("ownerName")} />
            </Field>
            <Field label="Phone" error={fieldErrors.phone}>
              <Input value={f.phone} onChange={set("phone")} />
            </Field>
            <Field label="Email" required error={fieldErrors.email}>
              <Input type="email" required autoComplete="off" value={f.email} onChange={set("email")} />
            </Field>
            <Field label="First password" required error={fieldErrors.password} hint="8+ characters with letters and numbers">
              <PasswordInput required autoComplete="new-password" value={f.password} onChange={set("password")} />
            </Field>
          </FormGrid>
          {error && (
            <div className="mt-4">
              <Alert>{error}</Alert>
            </div>
          )}
          <div className="mt-5 flex justify-end">
            <Button type="submit" icon={Building2} loading={busy}>
              Add business
            </Button>
          </div>
        </Card>
      </form>
    </div>
  );
}
