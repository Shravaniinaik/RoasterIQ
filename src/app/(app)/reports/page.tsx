"use client";

import React, { useMemo, useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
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
import { formatMonthYear } from "@/lib/utils";

export default function InsightsAndReportsPage() {
  const { dataset, selectedYear, selectedMonth, setMonthYear } = useWorkspace();
  const [podFilter, setPodFilter] = useState("");
  const [brandFilter, setBrandFilter] = useState("");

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

  const brandChartData = useMemo(
    () =>
      analytics.brand_coverage.map((b) => ({
        name: b.brand_code,
        fullName: b.brand_name,
        coverage: b.coverage_pct,
        gaps: b.gap_slots,
      })),
    [analytics.brand_coverage]
  );

  const processChartData = useMemo(
    () =>
      analytics.process_coverage.map((p) => ({
        name: p.process_code,
        fullName: p.process_name,
        coverage: p.coverage_pct,
        filled: p.filled_slots,
        required: p.required_slots,
      })),
    [analytics.process_coverage]
  );

  const workloadChartData = useMemo(
    () =>
      analytics.employee_metrics.slice(0, 16).map((e) => ({
        name: e.employee_code.replace("EMP-", "#"),
        fullName: e.full_name,
        utilization: e.utilization_pct,
        offs: e.weekly_off_days,
      })),
    [analytics.employee_metrics]
  );

  const exportUrl = (fmt: "csv" | "xlsx") =>
    `/api/export?kind=reports&format=${fmt}&year=${selectedYear}&month=${selectedMonth}`;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Workforce Insights & Operational Reports"
        description={`Real-time database analytics across workload distribution, weekly-off fairness, brand/process coverage, and dependency exposure for ${formatMonthYear(
          selectedYear,
          selectedMonth
        )}.`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Month"
              className="w-36"
              value={`${selectedYear}-${selectedMonth}`}
              onChange={(e) => {
                const [y, m] = e.target.value.split("-").map(Number);
                setMonthYear(y, m);
              }}
            >
              <option value="2026-12">December 2026</option>
              <option value="2026-11">November 2026</option>
              <option value="2027-01">January 2027</option>
            </Select>
            <Select
              aria-label="Pod filter"
              className="w-40"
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
            <a
              href={exportUrl("csv")}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#D5CFC2] bg-white px-3 text-xs font-medium text-[#1E2421] hover:bg-[#F7F5F0]"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </a>
            <a
              href={exportUrl("xlsx")}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[#D5CFC2] bg-white px-3 text-xs font-medium text-[#1E2421] hover:bg-[#F7F5F0]"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Excel
            </a>
          </div>
        }
      />

      {/* Key Report Metrics */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <div className="text-xs text-[#5C6460]">Monthly Roster Completion</div>
          <div className="mt-1 font-mono text-2xl font-semibold">
            {analytics.kpis.roster_completion_pct}%
          </div>
          <div className="mt-1 text-xs text-[#5C6460]">
            {dataset.roster_periods.length} stored period version(s)
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-[#5C6460]">Weekly-Off Fairness Spread</div>
          <div className="mt-1 font-mono text-2xl font-semibold">
            {analytics.weekly_off_fairness.min_offs}–
            {analytics.weekly_off_fairness.max_offs}d
          </div>
          <div className="mt-1 text-xs text-[#5C6460]">
            Avg {analytics.weekly_off_fairness.avg_offs} weekly offs / staff
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-[#5C6460]">Single-Employee Brands</div>
          <div className="mt-1 font-mono text-2xl font-semibold">
            {analytics.brand_coverage.filter((b) => b.is_single_employee).length} /{" "}
            {analytics.brand_coverage.length}
          </div>
          <div className="mt-1 text-xs text-[#5C6460]">
            {Math.round(
              (analytics.brand_coverage.filter((b) => b.is_single_employee).length /
                Math.max(1, analytics.brand_coverage.length)) *
                100
            )}
            % single-resource footprint
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-[#5C6460]">Unresolved Conflicts</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#A83232]">
            {analytics.validation?.hard_conflict_count ?? 0} hard
          </div>
          <div className="mt-1 text-xs text-[#5C6460]">
            {analytics.validation?.soft_conflict_count ?? 0} soft warnings
          </div>
        </Card>
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Brand Coverage Percentage</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={brandChartData} margin={{ left: -12, right: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFECE4" />
                  <XAxis dataKey="name" tick={{ fill: "#5C6460", fontSize: 10 }} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fill: "#5C6460", fontSize: 11 }} />
                  <Tooltip
                    formatter={(v) => [`${v}%`, "Coverage"]}
                    labelFormatter={(_, p) => p?.[0]?.payload?.fullName ?? ""}
                  />
                  <Bar dataKey="coverage" fill="#3F5E51" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Process Coverage Trends</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={processChartData} margin={{ left: -12, right: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFECE4" />
                  <XAxis dataKey="name" tick={{ fill: "#5C6460", fontSize: 11 }} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fill: "#5C6460", fontSize: 11 }} />
                  <Tooltip
                    formatter={(v) => [`${v}%`, "Coverage"]}
                    labelFormatter={(_, p) => p?.[0]?.payload?.fullName ?? ""}
                  />
                  <Bar dataKey="coverage" fill="#6F8F80" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts Row 2: Utilization & Weekly-Off Fairness */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Employee Workload Utilisation (%)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={workloadChartData} margin={{ left: -12, right: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFECE4" />
                  <XAxis dataKey="name" tick={{ fill: "#5C6460", fontSize: 10 }} />
                  <YAxis domain={[0, 110]} unit="%" tick={{ fill: "#5C6460", fontSize: 11 }} />
                  <Tooltip
                    formatter={(v) => [`${v}%`, "Utilisation"]}
                    labelFormatter={(_, p) => p?.[0]?.payload?.fullName ?? ""}
                  />
                  <Bar dataKey="utilization" fill="#4A6B5D" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Weekly-Off Fairness Distribution</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={workloadChartData} margin={{ left: -12, right: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFECE4" />
                  <XAxis dataKey="name" tick={{ fill: "#5C6460", fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fill: "#5C6460", fontSize: 11 }} />
                  <Tooltip
                    formatter={(v) => [`${v} days`, "Weekly Offs"]}
                    labelFormatter={(_, p) => p?.[0]?.payload?.fullName ?? ""}
                  />
                  <Bar dataKey="offs" fill="#9A8F7D" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Single-Employee Dependency & Employee Metrics Table */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Single-Employee Dependency Analysis</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {(analytics.validation?.single_employee_dependencies ?? []).map((d) => (
              <div
                key={d.brand_id}
                className="flex items-center justify-between rounded-md border border-[#EFECE4] px-3 py-2"
              >
                <div>
                  <div className="font-semibold text-[#1E2421]">{d.brand_name}</div>
                  <div className="text-[#5C6460]">
                    {d.employee_name} · {d.process_names.join(", ")}
                  </div>
                </div>
                <Badge tone={d.qualified_backup_count === 0 ? "critical" : "sage"}>
                  {d.qualified_backup_count} backups
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Employee Workload &amp; Fairness Table</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="max-h-96 overflow-y-auto overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-[#EFECE4] bg-[#FAF9F6] text-[#5C6460]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Employee</th>
                    <th className="px-3 py-2.5 font-medium text-right">Work</th>
                    <th className="px-3 py-2.5 font-medium text-right">Offs</th>
                    <th className="px-3 py-2.5 font-medium text-right">Leave</th>
                    <th className="px-4 py-2.5 font-medium text-right">Util %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE4]">
                  {analytics.employee_metrics.map((m) => (
                    <tr key={m.employee_id}>
                      <td className="px-4 py-2">
                        <span className="font-medium text-[#1E2421]">
                          {m.full_name}
                        </span>
                        <span className="ml-1.5 font-mono text-[11px] text-[#5C6460]">
                          {m.employee_code}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right font-mono">
                        {m.working_days}d
                      </td>
                      <td className="px-3 py-2 text-right font-mono">
                        {m.weekly_off_days}d
                      </td>
                      <td className="px-3 py-2 text-right font-mono">
                        {m.leave_days}d
                      </td>
                      <td className="px-4 py-2 text-right font-mono font-semibold text-[#2F4F42]">
                        {m.utilization_pct}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
