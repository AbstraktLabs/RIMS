"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Building2, ChevronLeft, ChevronRight, LogOut, Menu, Settings, ShieldCheck, X } from "lucide-react";
import { post } from "@/lib/client/api";

const NAV_ITEMS = [
  {
    href: "/platform",
    label: "Businesses",
    icon: Building2,
    isActive: (p: string) => p === "/platform" || p.startsWith("/platform/organizations"),
  },
  {
    href: "/platform/settings",
    label: "Settings",
    icon: Settings,
    isActive: (p: string) => p.startsWith("/platform/settings"),
  },
];

function PlatformBrand({ collapsed }: { collapsed: boolean }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white/15 text-white">
        <ShieldCheck className="h-5 w-5" />
      </div>
      {!collapsed && (
        <div className="w-full text-center leading-tight">
          <p className="truncate text-base font-bold text-white">Retail IMS</p>
          <p className="truncate text-xs font-medium text-white/70">Platform Admin</p>
        </div>
      )}
    </div>
  );
}

function PlatformNav({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Platform" className="flex-1 space-y-1 overflow-y-auto px-3 py-2 no-scrollbar">
      {NAV_ITEMS.map((item) => {
        const active = item.isActive(pathname);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            title={collapsed ? item.label : undefined}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-3 rounded-full py-3 text-sm font-semibold transition-all ${
              collapsed ? "justify-center px-0" : "px-4"
            } ${active ? "bg-white text-[#044d73] shadow-md" : "text-white/80 hover:bg-white/10 hover:text-white"}`}
          >
            <Icon size={19} className="shrink-0" />
            {!collapsed && <span className="truncate">{item.label}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

function PlatformFooter({ collapsed }: { collapsed: boolean }) {
  return (
    <div className="border-t border-white/10 px-3 py-4">
      <button
        type="button"
        title={collapsed ? "Sign out" : undefined}
        onClick={async () => {
          await post("/api/platform/logout").catch(() => undefined);
          window.location.assign(new URL("/platform/login", window.location.origin).href);
        }}
        className={`flex w-full items-center gap-3.5 rounded-full py-3.5 text-sm font-semibold text-white/80 transition-colors hover:bg-white/10 hover:text-red-300 ${
          collapsed ? "justify-center" : "px-4"
        }`}
      >
        <LogOut size={20} className="shrink-0" />
        {!collapsed && <span>Sign out</span>}
      </button>
    </div>
  );
}

export function PlatformSidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <>
      <aside
        className={`sticky top-3 m-3 hidden h-[calc(100dvh-1.5rem)] shrink-0 self-start flex-col rounded-3xl bg-[#044d73] shadow-sm transition-[width] duration-300 md:flex print:hidden ${
          collapsed ? "w-20" : "w-64"
        }`}
      >
        <div className={`relative flex flex-col items-center gap-2 pb-4 pt-6 ${collapsed ? "px-3" : "px-4"}`}>
          <PlatformBrand collapsed={collapsed} />
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={`flex h-7 w-7 items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-white ${collapsed ? "" : "absolute right-3 top-3"}`}
          >
            {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>
        </div>
        <PlatformNav collapsed={collapsed} />
        <PlatformFooter collapsed={collapsed} />
      </aside>

      <div className="fixed inset-x-0 top-0 z-30 flex h-14 items-center gap-3 bg-[#044d73] px-4 md:hidden print:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open menu"
          className="-ml-1 flex h-9 w-9 items-center justify-center rounded-full text-white hover:bg-white/10"
        >
          <Menu size={20} />
        </button>
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white">
          <ShieldCheck className="h-4 w-4" />
        </div>
        <span className="truncate text-sm font-bold text-white">Retail IMS · Platform</span>
      </div>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden print:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-zinc-900/40" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85%] flex-col rounded-r-3xl bg-[#044d73] shadow-xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close menu"
              className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full text-white hover:bg-white/10"
            >
              <X size={18} />
            </button>
            <div className="px-4 pb-4 pt-6">
              <PlatformBrand collapsed={false} />
            </div>
            <PlatformNav collapsed={false} onNavigate={() => setMobileOpen(false)} />
            <PlatformFooter collapsed={false} />
          </aside>
        </div>
      )}
    </>
  );
}
