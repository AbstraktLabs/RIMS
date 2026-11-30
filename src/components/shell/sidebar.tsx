"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Boxes,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  MapPin,
  Menu,
  Receipt,
  ScanBarcode,
  Settings,
  ShoppingCart,
  UserPlus,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { errorMessage, post, setAccessToken } from "@/lib/client/api";
import { useApi } from "@/lib/client/hooks";
import { useSession, type OrgSettings } from "@/lib/client/session";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  perm?: string | string[];
  exact?: boolean;
  /** active when the path contains this (e.g. any party's ledger) */
  match?: string;
  /** shown only when the business has this feature switched on */
  feature?: (s: OrgSettings) => boolean;
};
type NavGroup = { id: string; label: string; icon: LucideIcon; items: NavItem[] };
type Entry = NavItem | NavGroup;
const isGroup = (e: Entry): e is NavGroup => "items" in e;

// Same menu as the pharmacy IMS: Operations, Parties, Finance, Settings.
function entries(): Entry[] {
  return [
    { href: "", label: "Dashboard", icon: LayoutDashboard, perm: "dashboard.view", exact: true },
    {
      id: "operations",
      label: "Operations",
      icon: Boxes,
      items: [
        { href: "/inventory", label: "Inventory", icon: Boxes, perm: "products.view" },
        { href: "/batches", label: "Batches", icon: Layers, perm: "inventory.view", feature: (s) => s.enableBatchTracking || s.enableExpiryTracking },
        { href: "/serials", label: "Serials / IMEI", icon: ScanBarcode, perm: "inventory.view", feature: (s) => s.enableSerialTracking },
        { href: "/purchase", label: "Purchase", icon: Receipt, perm: "purchases.view" },
        { href: "/sales", label: "Sales", icon: ShoppingCart, perm: "sales.view" },
      ],
    },
    { href: "/parties", label: "Parties", icon: Users, perm: "parties.view", exact: true },
    {
      id: "finance",
      label: "Finance",
      icon: Wallet,
      items: [
        { href: "/parties/ledger", label: "Party Ledger", icon: FileText, perm: "parties.view", match: "/ledger" },
        { href: "/expense", label: "Expense", icon: Wallet, perm: "finance.view" },
        { href: "/analytics", label: "Analytics", icon: BarChart3, perm: "reports.view" },
      ],
    },
    {
      id: "settings",
      label: "Settings",
      icon: Settings,
      items: [
        { href: "/settings", label: "General", icon: Settings, perm: "settings.view", exact: true },
        { href: "/settings/add-account", label: "Add Account", icon: UserPlus, perm: "users.view" },
      ],
    },
  ];
}

function useNav() {
  const { base, can, settings } = useSession();
  const pathname = usePathname();
  const visible = (i: NavItem) => (!i.perm || can(i.perm)) && (!i.feature || i.feature(settings));
  const list = entries()
    .map((e) => (isGroup(e) ? { ...e, items: e.items.filter(visible) } : e))
    .filter((e) => (isGroup(e) ? e.items.length > 0 : visible(e)));
  const isActive = (i: NavItem) => {
    const href = base + i.href;
    if (i.match) return pathname.startsWith(base + "/parties/") && pathname.endsWith(i.match);
    if (i.href === "/parties") return pathname === href || (pathname.startsWith(href + "/") && !pathname.endsWith("/ledger"));
    return i.exact ? pathname === href : pathname === href || pathname.startsWith(href + "/");
  };
  return { list, isActive, base };
}

function Logo({ size = "md" }: { size?: "sm" | "md" }) {
  const { org } = useSession();
  const s = size === "sm" ? "h-8 w-8 text-xs" : "h-11 w-11 text-lg";
  return (
    <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white shadow-sm ${s}`}>
      {org.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={org.logoUrl} alt="" className="h-full w-full object-cover" />
      ) : (
        <span className="font-bold text-[#044d73]">{org.name.trim().charAt(0).toUpperCase()}</span>
      )}
    </div>
  );
}

interface SwitchableLocation {
  id: string;
  name: string;
  needsLogin: boolean;
}

/**
 * The owner moves between locations freely. Anyone else moves freely between
 * the locations they're assigned to; any other location asks for that
 * location's own login.
 */
function LocationSwitcher({ collapsed }: { collapsed: boolean }) {
  const { session, switchLocation, base } = useSession();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [signingInTo, setSigningInTo] = useState<SwitchableLocation | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const isOwner = session.user.isOwner;
  const { data } = useApi<{ items: SwitchableLocation[] }>(isOwner ? null : "/api/locations/switchable");
  const options: SwitchableLocation[] = isOwner
    ? session.locations.map((l) => ({ id: l.id, name: l.name, needsLogin: false }))
    : (data?.items ?? session.locations.map((l) => ({ id: l.id, name: l.name, needsLogin: false })));

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (options.length < 2 || collapsed) return null;
  const current = options.find((o) => o.id === session.activeLocationId);

  return (
    <div ref={box} className="relative px-4 pb-3">
      <button
        type="button"
        disabled={busy}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Active location"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-left text-white transition-colors hover:bg-white/15 disabled:opacity-60"
      >
        <MapPin className="h-4 w-4 shrink-0 text-white/70" />
        <span className="min-w-0 flex-1 truncate text-xs font-semibold">{current?.name ?? "Select location"}</span>
        <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-white/70 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Locations"
          className="absolute left-4 right-4 z-50 mt-1.5 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl"
        >
          {options.map((l) => {
            const active = l.id === session.activeLocationId;
            return (
              <button
                key={l.id}
                type="button"
                role="option"
                aria-selected={active}
                onClick={async () => {
                  setOpen(false);
                  if (active) return;
                  if (l.needsLogin) {
                    setSigningInTo(l);
                    return;
                  }
                  setBusy(true);
                  await switchLocation(l.id).catch(() => setBusy(false));
                }}
                className={`flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors ${
                  active ? "bg-[#044d73]/10 font-semibold text-[#044d73]" : "font-medium text-slate-700 hover:bg-slate-50"
                }`}
              >
                <span className="min-w-0 flex-1 truncate">{l.name}</span>
                {l.needsLogin && <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
                {active && <Check className="h-3.5 w-3.5 shrink-0 text-[#044d73]" />}
              </button>
            );
          })}
        </div>
      )}

      {/* rendered on <body> so it sits above the page, not inside the sidebar's layer */}
      {signingInTo && createPortal(<LocationSignIn location={signingInTo} onClose={() => setSigningInTo(null)} home={base} />, document.body)}
    </div>
  );
}

function LocationSignIn({ location, onClose, home }: { location: SwitchableLocation; onClose: () => void; home: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4" onClick={onClose}>
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            const s = await post<{ accessToken: string }>("/api/auth/location-login", {
              locationId: location.id,
              email: email.trim().toLowerCase(),
              password,
            });
            setAccessToken(s.accessToken);
            window.location.assign(home); // the new login may see different pages
          } catch (err) {
            setError(errorMessage(err));
            setBusy(false);
          }
        }}
        className="w-full max-w-sm rounded-xl bg-white text-slate-800 shadow-2xl"
      >
        <div className="flex items-center justify-between rounded-t-xl bg-[#044d73] px-5 py-3.5 text-white">
          <h3 className="flex items-center gap-2 text-sm font-bold">
            <KeyRound className="h-4 w-4" /> Sign in to {location.name}
          </h3>
          <button type="button" onClick={onClose} className="rounded-md p-1 hover:bg-white/10" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-4 p-5 text-xs">
          <p className="text-slate-500">Enter this location&apos;s login. You&apos;ll be signed out of the current one.</p>
          <div>
            <label className="mb-1.5 block font-semibold text-slate-700" htmlFor="loc-login-email">Email</label>
            <input
              id="loc-login-email"
              type="email"
              required
              autoFocus
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#044d73] focus:outline-none focus:ring-1 focus:ring-[#044d73]"
            />
          </div>
          <div>
            <label className="mb-1.5 block font-semibold text-slate-700" htmlFor="loc-login-password">Password</label>
            <div className="relative">
              <input
                id="loc-login-password"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-200 py-2 pl-3 pr-9 text-sm focus:border-[#044d73] focus:outline-none focus:ring-1 focus:ring-[#044d73]"
              />
              <button
                type="button"
                tabIndex={-1}
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((s) => !s)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#044d73]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-medium text-red-600">{error}</div>}
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3.5">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="rounded-lg bg-[#044d73] px-4 py-2 text-xs font-semibold text-white hover:bg-[#033f60] disabled:opacity-50">
            {busy ? "Signing in..." : "Sign in"}
          </button>
        </div>
      </form>
    </div>
  );
}

function NavLink({ item, collapsed, indent, onNavigate }: { item: NavItem; collapsed: boolean; indent?: boolean; onNavigate?: () => void }) {
  const { isActive, base } = useNav();
  const active = isActive(item);
  const Icon = item.icon;
  return (
    <Link
      href={base + item.href}
      onClick={onNavigate}
      title={collapsed ? item.label : undefined}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-3 rounded-full py-3 text-sm font-semibold transition-all ${
        collapsed ? "justify-center px-0" : indent ? "pl-10 pr-4" : "px-4"
      } ${active ? "bg-white text-[#044d73] shadow-md" : "text-white/80 hover:bg-white/10 hover:text-white"}`}
    >
      <Icon size={19} className="shrink-0" />
      {!collapsed && <span className="truncate">{item.label}</span>}
    </Link>
  );
}

function NavList({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { list, isActive } = useNav();
  const [open, setOpen] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(list.filter(isGroup).map((g) => [g.id, g.items.some(isActive)])),
  );
  const cls = "flex-1 space-y-1 overflow-y-auto px-3 py-2 no-scrollbar";
  if (collapsed) {
    return (
      <nav aria-label="Main" className={cls}>
        {list.flatMap((e) => (isGroup(e) ? e.items : [e])).map((i) => (
          <NavLink key={i.href} item={i} collapsed onNavigate={onNavigate} />
        ))}
      </nav>
    );
  }
  return (
    <nav aria-label="Main" className={cls}>
      {list.map((e) => {
        if (!isGroup(e)) return <NavLink key={e.href} item={e} collapsed={false} onNavigate={onNavigate} />;
        const isOpen = !!open[e.id];
        const Icon = e.icon;
        const hasActive = e.items.some(isActive);
        return (
          <div key={e.id}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpen((o) => ({ ...o, [e.id]: !o[e.id] }))}
              className={`flex w-full items-center gap-3 rounded-full px-4 py-3 text-sm font-semibold transition-all hover:bg-white/10 hover:text-white ${
                hasActive && !isOpen ? "text-white" : "text-white/70"
              }`}
            >
              <Icon size={19} className="shrink-0" />
              <span className="flex-1 truncate text-left">{e.label}</span>
              <ChevronDown size={15} className={`shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`} />
            </button>
            {isOpen && (
              <div className="mt-1 space-y-1">
                {e.items.map((i) => (
                  <NavLink key={i.href} item={i} collapsed={false} indent onNavigate={onNavigate} />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}

function UserFooter({ collapsed }: { collapsed: boolean }) {
  const { session, logout } = useSession();
  const initials = session.user.name
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <div className="space-y-2 border-t border-white/10 px-3 py-4">
      <div className={`flex items-center gap-3 ${collapsed ? "justify-center" : "px-3"}`} title={collapsed ? session.user.name : undefined}>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm font-bold text-white">{initials}</div>
        {!collapsed && (
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">{session.user.name}</p>
            <p className="truncate text-[11px] font-medium text-white/60">{session.user.email}</p>
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={logout}
        title={collapsed ? "Log out" : undefined}
        className={`flex w-full items-center gap-3.5 rounded-full py-3.5 text-sm font-semibold text-white/80 transition-colors hover:bg-white/10 hover:text-red-300 ${
          collapsed ? "justify-center" : "px-4"
        }`}
      >
        <LogOut size={20} className="shrink-0" />
        {!collapsed && <span>Log out</span>}
      </button>
    </div>
  );
}

function BrandName() {
  const { org } = useSession();
  const [first, ...rest] = org.name.trim().split(/\s+/);
  return (
    <div className="w-full text-center leading-tight">
      <p className="truncate text-base font-bold text-white">{first}</p>
      {rest.length > 0 && <p className="truncate text-base font-bold text-white">{rest.join(" ")}</p>}
    </div>
  );
}

export function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { org } = useSession();
  return (
    <>
      <aside
        className={`sticky top-3 m-3 hidden h-[calc(100dvh-1.5rem)] shrink-0 self-start flex-col rounded-3xl bg-[#044d73] shadow-sm transition-[width] duration-300 md:flex print:hidden ${
          collapsed ? "w-20" : "w-64"
        }`}
      >
        <div className={`relative flex flex-col items-center gap-2 pb-4 pt-6 ${collapsed ? "px-3" : "px-4"}`}>
          <Logo />
          {!collapsed && <BrandName />}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={`flex h-7 w-7 items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-white ${collapsed ? "" : "absolute right-3 top-3"}`}
          >
            {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
          </button>
        </div>
        <LocationSwitcher collapsed={collapsed} />
        <NavList collapsed={collapsed} />
        <UserFooter collapsed={collapsed} />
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
        <Logo size="sm" />
        <span className="truncate text-sm font-bold text-white">{org.name}</span>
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
            <div className="flex flex-col items-center gap-2 px-4 pb-4 pt-6">
              <Logo />
              <BrandName />
            </div>
            <LocationSwitcher collapsed={false} />
            <NavList collapsed={false} onNavigate={() => setMobileOpen(false)} />
            <UserFooter collapsed={false} />
          </aside>
        </div>
      )}
    </>
  );
}
