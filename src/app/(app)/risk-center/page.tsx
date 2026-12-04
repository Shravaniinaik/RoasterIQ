"use client";

import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  ArrowRight,
  Calendar,
  ShieldAlert,
} from "lucide-react";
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
import { cn, formatLongDate, formatMonthYear } from "@/lib/utils";

function RiskCenterInner() {
  const searchParams = useSearchParams();
  const initialDate = searchParams.get("date") ?? "";

  const { dataset, selectedYear, selectedMonth, setMonthYear } = useWorkspace();
  const [severityFilter, setSeverityFilter] = useState("all");
  const [podFilter, setPodFilter] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [selectedDate, setSelectedDate] = useState(initialDate);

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

  const effectiveSelectedDate = useMemo(() => {
    if (selectedDate) return selectedDate;
    const firstCritical = analytics.validation?.conflicts.find((c) => c.date)?.date;
    return firstCritical ?? analytics.validation?.daily_summary[0]?.date ?? "2026-12-15";
  }, [selectedDate, analytics.validation]);

  const dateBreakdown = useMemo(
    () =>
      analytics.coverage_grid.filter((c) => c.date === effectiveSelectedDate),
    [analytics.coverage_grid, effectiveSelectedDate]
  );

  const filteredConflicts = useMemo(() => {
    return (analytics.validation?.conflicts ?? []).filter((c) => {
      if (severityFilter !== "all" && c.severity !== severityFilter) return false;
      if (selectedDate && c.date && c.date !== selectedDate) return false;
      return true;
    });
  }, [analytics.validation, severityFilter, selectedDate]);

  const empMap = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e])),
    [dataset.employees]
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Coverage & Operational Risk Center"
        description={`Inspect daily SLA coverage gaps, understaffed processes, overloaded staff, and single-employee dependency risks for ${formatMonthYear(
          selectedYear,
          selectedMonth
        )}.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Month"
              className="w-40"
              value={`${selectedYear}-${selectedMonth}`}
              onChange={(e) => {
                const [y, m] = e.target.value.split("-").map(Number);
                setSelectedDate("");
                setMonthYear(y, m);
              }}
            >
              <option value="2026-12">December 2026</option>
              <option value="2026-11">November 2026</option>
              <option value="2027-01">January 2027</option>
            </Select>
            <Select
              aria-label="Pod filter"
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
              aria-label="Brand filter"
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

      {/* Top Coverage Summary */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Card className="p-4">
          <div className="text-xs text-[#5C6460]">Overall Coverage</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#1E2421]">
            {analytics.kpis.overall_coverage_pct}%
          </div>
          <div className="mt-1 text-xs text-[#5C6460]">
            {analytics.validation?.total_filled_slots ?? 0} of{" "}
            {analytics.validation?.total_required_slots ?? 0} slots
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-[#5C6460]">Hard Conflicts</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#A83232]">
            {analytics.validation?.hard_conflict_count ?? 0}
          </div>
          <div className="mt-1 text-xs text-[#5C6460]">Blocks publication</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-[#5C6460]">Soft / Fairness Warnings</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#9A5B13]">
            {analytics.validation?.soft_conflict_count ?? 0}
          </div>
          <div className="mt-1 text-xs text-[#5C6460]">Preferences / dependencies</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-[#5C6460]">Single-Employee Brands</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#1E2421]">
            {analytics.validation?.single_employee_dependencies.length ?? 0}
          </div>
          <div className="mt-1 text-xs text-[#5C6460]">Continuity exposure</div>
        </Card>
      </div>

      {/* Interactive Daily Heatmap + Selected Date Inspection */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Card className="xl:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>Interactive Coverage Heatmap</CardTitle>
              <p className="text-xs text-[#5C6460]">
                Select any date to inspect brand/process demand vs assigned staff.
              </p>
            </div>
            {selectedDate && (
              <button
                type="button"
                onClick={() => setSelectedDate("")}
                className="text-xs font-medium text-[#3F5E51] hover:underline"
              >
                Show All Dates
              </button>
            )}
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-7 gap-1.5">
              {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
                <div
                  key={d}
                  className="text-center text-[11px] font-medium text-[#5C6460]"
                >
                  {d}
                </div>
              ))}
              {(() => {
                const days = analytics.validation?.daily_summary ?? [];
                const firstDate = days[0]?.date;
                const offset = firstDate
                  ? new Date(`${firstDate}T00:00:00Z`).getUTCDay()
                  : 0;
                const blanks = Array.from({ length: offset }, (_, i) => (
                  <div key={`b-${i}`} className="h-12 rounded bg-[#FAF9F6]" />
                ));
                const cells = days.map((day) => {
                  const isSel = day.date === effectiveSelectedDate;
                  const cls =
                    day.status === "healthy"
                      ? "border-[#C8D9D0] bg-[#EBF1EE] text-[#2F4F42]"
                      : day.status === "partial"
                        ? "border-[#F0D9A8] bg-[#FEF6E6] text-[#9A5B13]"
                        : day.status === "critical"
                          ? "border-[#EEC2C2] bg-[#FDF0F0] text-[#A83232]"
                          : "border-[#E6E2D8] bg-[#F4F2ED] text-[#7B827E]";
                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() => setSelectedDate(day.date)}
                      className={cn(
                        "flex h-12 flex-col items-center justify-center rounded border text-[10px] font-mono",
                        cls,
                        isSel && "ring-2 ring-[#1E2421]"
                      )}
                    >
                      <span className="font-semibold">
                        {Number(day.date.slice(8, 10))}
                      </span>
                      <span>
                        {day.gap_slots > 0 ? `-${day.gap_slots}` : `${day.coverage_pct}%`}
                      </span>
                    </button>
                  );
                });
                return [...blanks, ...cells];
              })()}
            </div>
          </CardContent>
        </Card>

        <Card className="xl:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>
                Day Inspection — {formatLongDate(effectiveSelectedDate)}
              </CardTitle>
              <p className="text-xs text-[#5C6460]">
                Required vs actual assigned vs available resources per brand &amp; process
              </p>
            </div>
            <Link
              href="/simulator"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#3F5E51] hover:underline"
            >
              <Activity className="h-3.5 w-3.5" />
              Simulate Fix
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="max-h-[360px] overflow-y-auto overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-[#EFECE4] bg-[#FAF9F6] text-[#5C6460]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Brand / Process</th>
                    <th className="px-3 py-2.5 font-medium text-right">Req</th>
                    <th className="px-3 py-2.5 font-medium text-right">Assigned</th>
                    <th className="px-3 py-2.5 font-medium text-right">Avail</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE4]">
                  {dateBreakdown.map((c) => (
                    <tr
                      key={`${c.brand_id}-${c.process_id}`}
                      className={cn(c.gap > 0 && "bg-[#FDF9F9]")}
                    >
                      <td className="px-4 py-2">
                        <div className="font-medium text-[#1E2421]">
                          {c.brand_name} · {c.process_code}
                        </div>
                        <div className="text-[11px] text-[#5C6460]">
                          {c.assigned_employee_ids.length > 0
                            ? c.assigned_employee_ids
                                .map((id) => empMap.get(id)?.full_name)
                                .filter(Boolean)
                                .join(", ")
                            : "No active assignment"}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right font-mono">
                        {c.required_staff}
                      </td>
                      <td className="px-3 py-2 text-right font-mono">
                        {c.actual_staff}
                      </td>
                      <td className="px-3 py-2 text-right font-mono">
                        {c.available_assigned_count}
                      </td>
                      <td className="px-4 py-2">
                        <Badge
                          tone={
                            c.status === "covered"
                              ? "sage"
                              : c.status === "holiday"
                                ? "olive"
                                : c.status === "non_operating"
                                  ? "neutral"
                                  : "critical"
                          }
                        >
                          {c.gap > 0
                            ? `Gap (${c.gap})`
                            : c.status.replace("_", " ")}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Detailed Conflict Explanations */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[#A83232]" />
            <CardTitle>
              Actionable Conflict Diagnostics ({filteredConflicts.length})
            </CardTitle>
          </div>
          <Select
            aria-label="Filter by severity"
            className="w-40"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
          >
            <option value="all">All Severities</option>
            <option value="critical">Critical Only</option>
            <option value="warning">Warnings Only</option>
            <option value="info">Info / Soft</option>
          </Select>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {filteredConflicts.length === 0 ? (
            <div className="rounded-md border border-[#C8D9D0] bg-[#EBF1EE] p-4 text-sm text-[#2F4F42]">
              No conflicts match the active filters.
            </div>
          ) : (
            filteredConflicts.map((c) => (
              <div
                key={c.id}
                className={cn(
                  "rounded-md border p-3.5 text-xs",
                  c.severity === "critical"
                    ? "border-[#EEC2C2] bg-[#FDF9F9]"
                    : c.severity === "warning"
                      ? "border-[#F0D9A8] bg-[#FFFDF7]"
                      : "border-[#E6E2D8] bg-[#FAF9F6]"
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      tone={
                        c.severity === "critical"
                          ? "critical"
                          : c.severity === "warning"
                            ? "warn"
                            : "info"
                      }
                    >
                      {c.severity.toUpperCase()}
                    </Badge>
                    <Badge tone="neutral">{c.code.replace(/_/g, " ")}</Badge>
                    {c.brand_name && <Badge tone="sage">{c.brand_name}</Badge>}
                    {c.date && (
                      <span className="font-mono text-[#5C6460]">
                        {formatLongDate(c.date)}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    {c.brand_id && (
                      <Link
                        href={`/roster?brandId=${c.brand_id}`}
                        className="inline-flex items-center gap-1 font-medium text-[#3F5E51] hover:underline"
                      >
                        <Calendar className="h-3 w-3" />
                        View Roster
                      </Link>
                    )}
                    <Link
                      href={`/simulator${
                        c.employee_id ? `?employeeId=${c.employee_id}` : ""
                      }`}
                      className="inline-flex items-center gap-1 font-medium text-[#3F5E51] hover:underline"
                    >
                      Resolve in Simulator
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                </div>
                <p className="mt-2 font-medium text-[#1E2421]">{c.message}</p>
                <p className="mt-1 text-[#5C6460]">
                  <span className="font-semibold">Recommended action:</span>{" "}
                  {c.resolution_hint}
                </p>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Brand & Process Coverage Breakdown */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Brand-Wise Coverage</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {analytics.brand_coverage.map((b) => (
              <div
                key={b.brand_id}
                className="flex items-center justify-between rounded-md border border-[#EFECE4] px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-medium">{b.brand_name}</span>
                  <span className="ml-2 text-[#5C6460]">
                    ({b.filled_slots}/{b.required_slots} slots)
                  </span>
                </div>
                <Badge tone={b.gap_slots === 0 ? "sage" : "critical"}>
                  {b.coverage_pct}% {b.gap_slots > 0 ? `(${b.gap_slots} gap)` : ""}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Process-Wise Coverage</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {analytics.process_coverage.map((p) => (
              <div
                key={p.process_id}
                className="flex items-center justify-between rounded-md border border-[#EFECE4] px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-mono font-semibold text-[#3F5E51] mr-2">
                    {p.process_code}
                  </span>
                  <span className="font-medium">{p.process_name}</span>
                </div>
                <Badge tone={p.gap_slots === 0 ? "sage" : "warn"}>
                  {p.coverage_pct}% ({p.filled_slots}/{p.required_slots})
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function RiskCenterPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-[#5C6460]">Loading risk center...</div>}>
      <RiskCenterInner />
    </Suspense>
  );
}
