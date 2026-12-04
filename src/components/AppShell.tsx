"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Building2,
  CalendarCheck2,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Database,
  LayoutDashboard,
  Menu,
  RefreshCw,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Banner, RosterIQLogo } from "./ui/primitives";
import { useWorkspace } from "./WorkspaceProvider";

const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/people", label: "People & Pods", icon: Users },
  { href: "/brands", label: "Brands & Processes", icon: Building2 },
  { href: "/availability", label: "Availability & Leave", icon: CalendarClock },
  { href: "/roster", label: "Roster Planner", icon: CalendarCheck2 },
  { href: "/risk-center", label: "Coverage & Risk", icon: AlertTriangle },
  { href: "/simulator", label: "What-If Simulator", icon: Activity },
  { href: "/reports", label: "Insights & Reports", icon: BarChart3 },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { dataset, storageMode, refreshing, refresh, toast, clearToast } =
    useWorkspace();

  const activeEmpCount = dataset.employees.filter(
    (e) => e.employment_status === "active"
  ).length;
  const activeBrandCount = dataset.brands.filter((b) => b.is_active).length;

  const navList = (isCompact: boolean, onNavigate?: () => void) => (
    <nav aria-label="Primary Navigation" className="flex-1 space-y-1 px-2.5 py-3">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active =
          item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            title={isCompact ? item.label : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13.5px] font-medium transition-colors",
              active
                ? "bg-[#EBF1EE] text-[#2B473B] border border-[#C8D9D0]"
                : "text-[#454D49] hover:bg-[#EFECE4] hover:text-[#1E2421] border border-transparent"
            )}
          >
            <Icon
              className={cn(
                "h-4 w-4 shrink-0",
                active ? "text-[#3F5E51]" : "text-[#6B736E]"
              )}
            />
            {!isCompact && <span className="truncate">{item.label}</span>}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen w-full bg-[#FAF9F6] text-[#1E2421]">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "hidden lg:flex lg:flex-col lg:shrink-0 border-r border-[#E6E2D8] bg-[#F4F2ED] transition-all duration-150",
          collapsed ? "lg:w-[68px]" : "lg:w-[244px]"
        )}
      >
        <div className="flex h-14 items-center justify-between border-b border-[#E6E2D8] px-3.5">
          <Link href="/" className="min-w-0">
            <RosterIQLogo compact={collapsed} />
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="rounded p-1 text-[#5C6460] hover:bg-[#E6E2D8] hover:text-[#1E2421]"
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        {navList(collapsed)}

        <div className="border-t border-[#E6E2D8] p-3">
          {!collapsed ? (
            <div className="space-y-2 text-[11px] text-[#5C6460]">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-medium text-[#37403B]">
                  <Database className="h-3.5 w-3.5 text-[#3F5E51]" />
                  {storageMode === "supabase"
                    ? "Supabase PG"
                    : storageMode === "postgres"
                      ? "Neon Postgres"
                      : "Local Store"}
                </span>
                <button
                  type="button"
                  onClick={() => refresh()}
                  disabled={refreshing}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-[#3F5E51] hover:bg-[#E6E2D8]"
                  title="Sync workspace data"
                >
                  <RefreshCw
                    className={cn("h-3 w-3", refreshing && "animate-spin")}
                  />
                  Sync
                </button>
              </div>
              <div className="flex items-center justify-between text-[11px]">
                <span>{activeEmpCount} active staff</span>
                <span>{activeBrandCount} brands</span>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => refresh()}
              title="Sync workspace data"
              className="mx-auto flex h-8 w-8 items-center justify-center rounded-md text-[#3F5E51] hover:bg-[#E6E2D8]"
            >
              <RefreshCw
                className={cn("h-4 w-4", refreshing && "animate-spin")}
              />
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#1E2421]/40"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-68 max-w-[85vw] flex-col border-r border-[#E6E2D8] bg-[#F4F2ED]">
            <div className="flex h-14 items-center justify-between border-b border-[#E6E2D8] px-4">
              <RosterIQLogo />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="rounded p-1.5 text-[#5C6460] hover:bg-[#E6E2D8]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {navList(false, () => setMobileOpen(false))}
            <div className="border-t border-[#E6E2D8] px-4 py-3 text-xs text-[#5C6460]">
              <div className="flex items-center justify-between">
                <span>
                  {storageMode === "supabase"
                    ? "Supabase PostgreSQL"
                    : storageMode === "postgres"
                      ? "Neon PostgreSQL"
                      : "Local Store"}
                </span>
                <span>
                  {activeEmpCount} staff · {activeBrandCount} brands
                </span>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile/Tablet Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[#E6E2D8] bg-[#FAF9F6]/95 px-4 backdrop-blur lg:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-md border border-[#D5CFC2] bg-white p-1.5 text-[#1E2421] hover:bg-[#F4F2ED]"
            >
              <Menu className="h-5 w-5" />
            </button>
            <RosterIQLogo />
          </div>
          <button
            type="button"
            onClick={() => refresh()}
            disabled={refreshing}
            aria-label="Refresh data"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#D5CFC2] bg-white px-2.5 text-xs font-medium text-[#1E2421]"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} />
            Sync
          </button>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 sm:px-6 lg:px-8">
          {toast && (
            <div className="mb-4">
              <Banner
                tone={toast.tone}
                message={toast.text}
                onDismiss={clearToast}
              />
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
