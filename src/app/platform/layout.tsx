"use client";

import { Suspense } from "react";
import { usePathname } from "next/navigation";
import { PlatformSidebar } from "@/components/shell/platform-sidebar";
import { LoadingBlock } from "@/components/ui/primitives";

export default function PlatformLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-zinc-50" />}>
      <PlatformShell>{children}</PlatformShell>
    </Suspense>
  );
}

function PlatformShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/platform/login") return <>{children}</>;
  return (
    <div className="flex min-h-screen bg-zinc-50 print:block print:min-h-0 print:bg-white">
      <PlatformSidebar />
      <main className="min-w-0 flex-1 p-3.5 pt-[4.5rem] sm:p-5 sm:pt-[4.5rem] md:p-6 md:pt-6 print:m-0 print:w-full print:p-0">
        <Suspense fallback={<LoadingBlock />}>{children}</Suspense>
      </main>
    </div>
  );
}
