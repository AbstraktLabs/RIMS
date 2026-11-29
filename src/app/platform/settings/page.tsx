"use client";

import { useState } from "react";
import { KeyRound, Save } from "lucide-react";
import { Field, FormGrid, Input } from "@/components/ui/form";
import { Alert, Button, Card, CardHeader, ErrorState, LoadingBlock, PageHeader } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { patch, post } from "@/lib/client/api";
import { useAction, useApi } from "@/lib/client/hooks";

// The platform admin's own details and password.

interface Me {
  admin: { id: string; name: string; email: string; lastLoginAt: string | null };
}

export default function PlatformSettingsPage() {
  const { data, error, loading, reload, setData } = useApi<Me>("/api/platform/me");
  if (error) return <Card><ErrorState message={error} onRetry={reload} /></Card>;
  if (loading || !data) return <LoadingBlock />;
  return (
    <div>
      <PageHeader title="Settings" subtitle="Your platform admin account" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Profile key={data.admin.name + data.admin.email} me={data} onSaved={setData} />
        <Password />
      </div>
    </div>
  );
}

function Profile({ me, onSaved }: { me: Me; onSaved: (m: Me) => void }) {
  const toast = useToast();
  const [name, setName] = useState(me.admin.name);
  const [email, setEmail] = useState(me.admin.email);
  const { busy, error, fieldErrors, run } = useAction();
  const dirty = name.trim() !== me.admin.name || email.trim().toLowerCase() !== me.admin.email.toLowerCase();
  return (
    <Card>
      <CardHeader title="Your details" subtitle="The email is what you sign in with" />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            const r = await patch<Me>("/api/platform/me", { name, email });
            toast("Details saved");
            onSaved(r);
          });
        }}
      >
        <FormGrid>
          <Field label="Name" required error={fieldErrors.name}>
            <Input required value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Email" required error={fieldErrors.email}>
            <Input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
        </FormGrid>
        {error && <div className="mt-4"><Alert>{error}</Alert></div>}
        <div className="mt-5 flex justify-end">
          <Button type="submit" icon={Save} loading={busy} disabled={!dirty}>
            Save
          </Button>
        </div>
      </form>
    </Card>
  );
}

function Password() {
  const toast = useToast();
  const [f, setF] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const { busy, error, fieldErrors, run } = useAction();
  const mismatch = f.confirm.length > 0 && f.confirm !== f.newPassword;
  return (
    <Card>
      <CardHeader title="Change password" />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (mismatch) return;
          void run(async () => {
            await post("/api/platform/change-password", { currentPassword: f.currentPassword, newPassword: f.newPassword });
            toast("Password changed");
            setF({ currentPassword: "", newPassword: "", confirm: "" });
          });
        }}
      >
        <FormGrid cols={1}>
          <Field label="Current password" required error={fieldErrors.currentPassword}>
            <Input type="password" required autoComplete="current-password" value={f.currentPassword} onChange={(e) => setF({ ...f, currentPassword: e.target.value })} />
          </Field>
          <Field label="New password" required error={fieldErrors.newPassword} hint="8+ characters with letters and numbers">
            <Input type="password" required autoComplete="new-password" value={f.newPassword} onChange={(e) => setF({ ...f, newPassword: e.target.value })} />
          </Field>
          <Field label="Confirm new password" required error={mismatch ? "Doesn't match the new password" : undefined}>
            <Input type="password" required autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} />
          </Field>
        </FormGrid>
        {error && <div className="mt-4"><Alert>{error}</Alert></div>}
        <div className="mt-5 flex justify-end">
          <Button type="submit" icon={KeyRound} loading={busy} disabled={mismatch}>
            Change password
          </Button>
        </div>
      </form>
    </Card>
  );
}
