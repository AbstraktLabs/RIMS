"use client";

import { Suspense, useState } from "react";
import { Clock, Lock, X } from "lucide-react";
import { Sidebar } from "@/components/shell/sidebar";
import { DotsLoader, LoadingBlock } from "@/components/ui/primitives";
import { SessionProvider, useSession } from "@/lib/client/session";

const DAY = 86_400_000;

/** "Your free trial ends in N days" while a trial is running. */
const WARN_DAYS = 7;

function TrialBanner() {
  const { readOnly, org } = useSession();
  const [now] = useState(() => Date.now());
  const storageKey = `rims:trial-banner-dismissed:${org.id}`;
  const [dismissed, setDismissed] = useState(() => {
    try {
      return typeof window !== "undefined" && sessionStorage.getItem(storageKey) === "1";
    } catch {
      return false;
    }
  });
  if (readOnly || org.status !== "TRIAL" || !org.trialEndsAt || dismissed) return null;
  const ends = new Date(org.trialEndsAt);
  const days = Math.max(0, Math.ceil((ends.getTime() - now) / DAY));
  if (days > WARN_DAYS) return null; // only warn in the trial's last week
  const soon = days <= 3;
  const when = days === 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
  const dismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem(storageKey, "1");
    } catch {
      // ignore storage errors
    }
  };
  return (
    <div
      className={`mb-4 flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium print:hidden ${
        soon ? "border-amber-200 bg-amber-50 text-amber-800" : "border-[#044d73]/15 bg-[#044d73]/5 text-[#044d73]"
      }`}
    >
      <Clock className="h-4 w-4 shrink-0" />
      <span className="flex-1">
        Your free trial ends {when} ({ends.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}). After that you can still view
        your data, but changes need an active plan — contact us to activate it.
      </span>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss trial banner"
        className="shrink-0 rounded p-0.5 opacity-60 transition-opacity hover:opacity-100"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

function ReadOnlyBanner() {
  const { readOnly, org } = useSession();
  if (!readOnly) return null;
  return (
    <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-800 print:hidden">
      <Lock className="h-4 w-4 shrink-0" />
      {org.status === "SUSPENDED"
        ? "This account is suspended. You can view your data but can’t make changes. Contact support to reactivate."
        : "Your free trial has ended. You can view your data but can’t make changes until a plan is activated."}
    </div>
  );
}

export default function TenantLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-zinc-50">
          <DotsLoader text="Loading your store…" />
        </div>
      }
    >
      <div className="flex min-h-screen bg-zinc-50 print:block print:min-h-0 print:bg-white">
        <Sidebar />
        <main className="@container min-w-0 flex-1 p-3.5 pt-[4.5rem] sm:p-5 sm:pt-[4.5rem] md:p-6 md:pt-6 print:m-0 print:w-full print:p-0">
          <ReadOnlyBanner />
          <TrialBanner />
          <Suspense fallback={<LoadingBlock />}>{children}</Suspense>
        </main>
      </div>
    </SessionProvider>
  );
}
