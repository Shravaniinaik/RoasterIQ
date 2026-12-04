"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  Layers,
  ShieldAlert,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  PageHeader,
  Select,
} from "@/components/ui/primitives";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { computeDashboardAndReports } from "@/lib/scheduling/analytics";
import { cn, formatLongDate, formatMonthYear, formatShortDate } from "@/lib/utils";

export default function OverviewDashboardPage() {
  const router = useRouter();
  const { dataset, selectedYear, selectedMonth, setMonthYear } = useWorkspace();
  const [podFilter, setPodFilter] = useState("");
  const [brandFilter, setBrandFilter] = useState("");

  const availableMonths = useMemo(() => {
    const map = new Map<string, { year: number; month: number }>();
    for (const p of dataset.roster_periods) {
      map.set(`${p.year}-${p.month}`, { year: p.year, month: p.month });
    }
    map.set("2026-12", { year: 2026, month: 12 });
    map.set("2026-11", { year: 2026, month: 11 });
    return Array.from(map.values()).sort(
      (a, b) => b.year - a.year || b.month - a.month
    );
  }, [dataset.roster_periods]);

  const analytics = useMemo(
    () =>
      computeDashboardAndReports(dataset, {
        year: selectedYear,
        month: selectedMonth,
        pod_id: podFilter || undefined,
        brand_id: brandFilter || undefined,
      }),
    [dataset, selectedYear, selectedMonth, podFilter, brandFilter]
  );

  const empMap = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e])),
    [dataset.employees]
  );
  const podMap = useMemo(
    () => new Map(dataset.pods.map((p) => [p.id, p])),
    [dataset.pods]
  );

  const utilizationChartData = useMemo(() => {
    return [...analytics.employee_metrics]
      .sort((a, b) => b.utilization_pct - a.utilization_pct)
      .slice(0, 12)
      .map((m) => ({
        name: m.full_name.split(" ")[0],
        fullName: m.full_name,
        utilization: m.utilization_pct,
        workingDays: m.working_days,
      }));
  }, [analytics.employee_metrics]);

  const criticalAlerts = useMemo(() => {
    return (analytics.validation?.conflicts ?? [])
      .filter((c) => c.severity === "critical" || c.severity === "warning")
      .slice(0, 8);
  }, [analytics.validation]);

  const kpiCards = [
    {
      label: "Total Employees",
      value: analytics.kpis.total_employees,
      sub: `${dataset.employees.filter((e) => e.employment_status === "active").length} active org-wide`,
      icon: Users,
      href: "/people",
      tone: "neutral" as const,
    },
    {
      label: "Active Brands",
      value: analytics.kpis.active_brands,
      sub: `${analytics.brand_coverage.filter((b) => b.is_single_employee).length} single-resource`,
      icon: Building2,
      href: "/brands",
      tone: "neutral" as const,
    },
    {
      label: "Operational Pods",
      value: analytics.kpis.operational_pods,
      sub: "Lead-managed pods",
      icon: Layers,
      href: "/people",
      tone: "neutral" as const,
    },
    {
      label: "Active Processes",
      value: analytics.kpis.active_processes,
      sub: "CS, ACC, NDR, RET+",
      icon: CheckCircle2,
      href: "/brands",
      tone: "neutral" as const,
    },
    {
      label: "Roster Completion",
      value: `${analytics.kpis.roster_completion_pct}%`,
      sub: analytics.period ? analytics.period.status.toUpperCase() : "No roster",
      icon: CalendarCheck2,
      href: "/roster",
      tone: "sage" as const,
    },
    {
      label: "Required Coverage",
      value: `${analytics.kpis.overall_coverage_pct}%`,
      sub: `${analytics.validation?.total_filled_slots ?? 0}/${analytics.validation?.total_required_slots ?? 0} slots filled`,
      icon: ShieldAlert,
      href: "/risk-center",
      tone:
        analytics.kpis.overall_coverage_pct >= 98
          ? ("sage" as const)
          : ("warn" as const),
    },
    {
      label: "Pending Leaves",
      value: analytics.kpis.pending_leave_requests,
      sub: "Awaiting manager review",
      icon: CalendarClock,
      href: "/availability",
      tone: analytics.kpis.pending_leave_requests > 0 ? ("warn" as const) : ("sage" as const),
    },
    {
      label: "Critical Gaps",
      value: analytics.kpis.critical_coverage_gaps,
      sub:
        analytics.kpis.critical_coverage_gaps > 0
          ? "Requires resolution"
          : "All SLA rules met",
      icon: AlertTriangle,
      href: "/risk-center",
      tone:
        analytics.kpis.critical_coverage_gaps > 0
          ? ("critical" as const)
          : ("sage" as const),
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Operations Overview"
        description={`Live workforce continuity, SLA coverage, and scheduling risk posture for ${formatMonthYear(
          selectedYear,
          selectedMonth
        )}.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Filter month"
              className="w-40"
              value={`${selectedYear}-${selectedMonth}`}
              onChange={(e) => {
                const [y, m] = e.target.value.split("-").map(Number);
                setMonthYear(y, m);
              }}
            >
              {availableMonths.map((ym) => (
                <option key={`${ym.year}-${ym.month}`} value={`${ym.year}-${ym.month}`}>
                  {formatMonthYear(ym.year, ym.month)}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filter by pod"
              className="w-44"
              value={podFilter}
              onChange={(e) => {
                setPodFilter(e.target.value);
                setBrandFilter("");
              }}
            >
              <option value="">All Pods</option>
              {dataset.pods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
            <Select
              aria-label="Filter by brand"
              className="w-44"
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
            >
              <option value="">All Brands</option>
              {dataset.brands
                .filter((b) => !podFilter || b.pod_id === podFilter)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
            </Select>
          </div>
        }
      />

      {/* KPI Grid */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {kpiCards.map((k) => {
          const Icon = k.icon;
          const borderTone =
            k.tone === "critical"
              ? "border-[#EEC2C2] bg-[#FDF9F9]"
              : k.tone === "warn"
                ? "border-[#F0D9A8]"
                : "border-[#E6E2D8]";
          return (
            <Link
              key={k.label}
              href={k.href}
              className={cn(
                "group rounded-lg border bg-white p-4 transition-colors hover:border-[#3F5E51]",
                borderTone
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-[#5C6460]">
                  {k.label}
                </span>
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    k.tone === "critical"
                      ? "text-[#A83232]"
                      : k.tone === "warn"
                        ? "text-[#9A5B13]"
                        : "text-[#3F5E51]"
                  )}
                />
              </div>
              <div className="mt-2 text-2xl font-semibold tracking-tight text-[#1E2421]">
                {k.value}
              </div>
              <div className="mt-1 flex items-center justify-between text-xs text-[#5C6460]">
                <span className="truncate">{k.sub}</span>
                <ArrowRight className="h-3.5 w-3.5 opacity-0 transition-opacity group-hover:opacity-100 text-[#3F5E51]" />
              </div>
            </Link>
          );
        })}
      </section>

      {/* Daily Coverage Heatmap + Critical Operational Alerts */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>Daily Coverage Heatmap</CardTitle>
              <p className="text-xs text-[#5C6460]">
                Click any date to inspect brand/process staffing gaps in the Risk Center.
              </p>
            </div>
            <Link
              href="/risk-center"
              className="text-xs font-medium text-[#3F5E51] hover:underline"
            >
              Open Risk Center
            </Link>
          </CardHeader>
          <CardContent>
            {analytics.validation ? (
              <>
                <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
                  {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                    <div
                      key={d}
                      className="text-center text-[11px] font-medium text-[#5C6460]"
                    >
                      {d}
                    </div>
                  ))}
                  {(() => {
                    const firstDate = analytics.validation.daily_summary[0]?.date;
                    const offset = firstDate
                      ? new Date(`${firstDate}T00:00:00Z`).getUTCDay()
                      : 0;
                    const blanks = Array.from({ length: offset }, (_, i) => (
                      <div key={`blank-${i}`} className="h-14 rounded-md bg-[#FAF9F6]" />
                    ));
                    const cells = analytics.validation.daily_summary.map((day) => {
                      const dayNum = Number(day.date.slice(8, 10));
                      const cellStyle =
                        day.status === "healthy"
                          ? "border-[#C8D9D0] bg-[#EBF1EE] text-[#2F4F42] hover:bg-[#DCE7E1]"
                          : day.status === "partial"
                            ? "border-[#F0D9A8] bg-[#FEF6E6] text-[#9A5B13] hover:bg-[#FCECC9]"
                            : day.status === "critical"
                              ? "border-[#EEC2C2] bg-[#FDF0F0] text-[#A83232] hover:bg-[#F9DADA]"
                              : "border-[#E6E2D8] bg-[#F4F2ED] text-[#7B827E]";
                      return (
                        <button
                          key={day.date}
                          type="button"
                          onClick={() => router.push(`/risk-center?date=${day.date}`)}
                          className={cn(
                            "flex h-14 flex-col items-start justify-between rounded-md border p-1.5 text-left transition-colors",
                            cellStyle
                          )}
                          title={`${day.date}: ${day.filled_slots}/${day.required_slots} covered (${day.coverage_pct}%)`}
                        >
                          <span className="font-mono text-[11px] font-semibold">
                            {dayNum}
                          </span>
                          <span className="text-[10px] font-medium leading-none">
                            {day.status === "non_operating"
                              ? "Off"
                              : day.gap_slots > 0
                                ? `-${day.gap_slots} gap`
                                : `${day.coverage_pct}%`}
                          </span>
                        </button>
                      );
                    });
                    return [...blanks, ...cells];
                  })()}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-[#5C6460]">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-[#EBF1EE] border border-[#C8D9D0]" />
                    100% Covered
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-[#FEF6E6] border border-[#F0D9A8]" />
                    Partial / Shortfall
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-xs bg-[#FDF0F0] border border-[#EEC2C2]" />
                    Critical Gap
                  </span>
                </div>
              </>
            ) : (
              <p className="text-sm text-[#5C6460]">
                No roster generated for this period yet. Visit Roster Planner to generate.
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-5">
          <CardHeader>
            <CardTitle>Critical Operational Alerts</CardTitle>
            <Badge tone={criticalAlerts.length > 0 ? "critical" : "sage"}>
              {criticalAlerts.length} active
            </Badge>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {criticalAlerts.length === 0 ? (
              <div className="rounded-md border border-[#C8D9D0] bg-[#EBF1EE] p-4 text-sm text-[#2F4F42]">
                No critical scheduling gaps or capacity violations detected for this selection.
              </div>
            ) : (
              criticalAlerts.map((alert) => (
                <Link
                  key={alert.id}
                  href={
                    alert.date
                      ? `/risk-center?date=${alert.date}`
                      : "/risk-center"
                  }
                  className={cn(
                    "block rounded-md border p-3 transition-colors hover:border-[#3F5E51]",
                    alert.severity === "critical"
                      ? "border-[#EEC2C2] bg-[#FDF9F9]"
                      : "border-[#F0D9A8] bg-[#FFFDF7]"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone={alert.severity === "critical" ? "critical" : "warn"}>
                      {alert.code.replace(/_/g, " ")}
                    </Badge>
                    {alert.date && (
                      <span className="font-mono text-[11px] text-[#5C6460]">
                        {formatShortDate(alert.date)}
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#1E2421]">
                    {alert.message}
                  </p>
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Brand Coverage Overview + Resource Utilisation Chart */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-6">
          <CardHeader>
            <CardTitle>Brand Coverage Overview</CardTitle>
            <Link
              href="/brands"
              className="text-xs font-medium text-[#3F5E51] hover:underline"
            >
              Manage Rules
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#EFECE4] bg-[#FAF9F6] text-[#5C6460]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Brand</th>
                    <th className="px-3 py-2.5 font-medium">Staffing</th>
                    <th className="px-3 py-2.5 font-medium text-right">Slots</th>
                    <th className="px-4 py-2.5 font-medium text-right">Coverage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE4]">
                  {analytics.brand_coverage.map((b) => (
                    <tr
                      key={b.brand_id}
                      className="hover:bg-[#FAF9F6] cursor-pointer"
                      onClick={() => router.push(`/roster?brandId=${b.brand_id}`)}
                    >
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-[#1E2421]">{b.brand_name}</div>
                        <div className="text-[11px] text-[#5C6460]">
                          {podMap.get(b.pod_id)?.code}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge tone={b.is_single_employee ? "warn" : "sage"}>
                          {b.is_single_employee
                            ? "1 Dedicated"
                            : `${b.assigned_employee_count} Assigned`}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[#454D49]">
                        {b.filled_slots}/{b.required_slots}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <span
                          className={cn(
                            "font-mono font-semibold",
                            b.coverage_pct === 100
                              ? "text-[#2F4F42]"
                              : b.coverage_pct >= 90
                                ? "text-[#9A5B13]"
                                : "text-[#A83232]"
                          )}
                        >
                          {b.coverage_pct}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card className="xl:col-span-6">
          <CardHeader>
            <div>
              <CardTitle>Resource Utilisation (Top 12 Staff)</CardTitle>
              <p className="text-xs text-[#5C6460]">
                Monthly assigned workload vs configured daily capacity limit
              </p>
            </div>
            <Link
              href="/reports"
              className="text-xs font-medium text-[#3F5E51] hover:underline"
            >
              Full Analytics
            </Link>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={utilizationChartData}
                  margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFECE4" />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: "#5C6460", fontSize: 11 }}
                    axisLine={{ stroke: "#E6E2D8" }}
                  />
                  <YAxis
                    domain={[0, 120]}
                    tick={{ fill: "#5C6460", fontSize: 11 }}
                    axisLine={{ stroke: "#E6E2D8" }}
                    unit="%"
                  />
                  <Tooltip
                    formatter={(val) => [`${val}%`, "Capacity Utilisation"]}
                    labelFormatter={(_, payload) =>
                      payload?.[0]?.payload?.fullName ?? ""
                    }
                    contentStyle={{
                      backgroundColor: "#FFFFFF",
                      borderColor: "#E6E2D8",
                      borderRadius: "6px",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="utilization" fill="#3F5E51" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Bottom Row: Weekly-Off Fairness + Single-Employee Dependency + Upcoming Absences */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Weekly-Off Fairness</CardTitle>
            <Badge tone={analytics.weekly_off_fairness.spread <= 2 ? "sage" : "warn"}>
              Spread: {analytics.weekly_off_fairness.spread}d
            </Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-md bg-[#F4F2ED] p-2.5">
                <div className="text-[11px] text-[#5C6460]">Minimum</div>
                <div className="mt-0.5 font-mono text-lg font-semibold">
                  {analytics.weekly_off_fairness.min_offs}d
                </div>
              </div>
              <div className="rounded-md bg-[#EBF1EE] p-2.5">
                <div className="text-[11px] text-[#2F4F42]">Average</div>
                <div className="mt-0.5 font-mono text-lg font-semibold text-[#2F4F42]">
                  {analytics.weekly_off_fairness.avg_offs}d
                </div>
              </div>
              <div className="rounded-md bg-[#F4F2ED] p-2.5">
                <div className="text-[11px] text-[#5C6460]">Maximum</div>
                <div className="mt-0.5 font-mono text-lg font-semibold">
                  {analytics.weekly_off_fairness.max_offs}d
                </div>
              </div>
            </div>
            <p className="text-xs text-[#5C6460]">
              Tracks monthly scheduled weekly offs per active employee while respecting mandatory SLA days.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Single-Employee Dependencies</CardTitle>
            <Badge tone="warn">
              {analytics.validation?.single_employee_dependencies.length ?? 0} brands
            </Badge>
          </CardHeader>
          <CardContent className="space-y-2">
            {(analytics.validation?.single_employee_dependencies ?? [])
              .slice(0, 5)
              .map((dep) => (
                <div
                  key={dep.brand_id}
                  className="flex items-center justify-between gap-2 rounded-md border border-[#EFECE4] bg-[#FAF9F6] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-[#1E2421]">
                      {dep.brand_name}
                    </div>
                    <div className="truncate text-[11px] text-[#5C6460]">
                      Owner: {dep.employee_name} ({dep.process_names.join(", ")})
                    </div>
                  </div>
                  <Badge tone={dep.qualified_backup_count === 0 ? "critical" : "sage"}>
                    {dep.qualified_backup_count} backups
                  </Badge>
                </div>
              ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Upcoming Absences</CardTitle>
            <Link
              href="/availability"
              className="text-xs font-medium text-[#3F5E51] hover:underline"
            >
              Review All
            </Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {analytics.upcoming_absences.slice(0, 5).map((lr) => {
              const emp = empMap.get(lr.employee_id);
              return (
                <Link
                  key={lr.id}
                  href="/availability"
                  className="flex items-center justify-between gap-2 rounded-md border border-[#EFECE4] px-3 py-2 text-xs hover:bg-[#FAF9F6]"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-[#1E2421]">
                      {emp?.full_name ?? "Employee"}
                    </div>
                    <div className="font-mono text-[11px] text-[#5C6460]">
                      {formatLongDate(lr.start_date)}
                      {lr.end_date !== lr.start_date
                        ? ` – ${formatShortDate(lr.end_date)}`
                        : ""}
                    </div>
                  </div>
                  <Badge tone={lr.status === "approved" ? "sage" : "warn"}>
                    {lr.status}
                  </Badge>
                </Link>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
