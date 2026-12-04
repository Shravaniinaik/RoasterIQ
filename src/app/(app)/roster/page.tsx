"use client";

import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  Badge,
  Banner,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  FieldLabel,
  Input,
  Modal,
  PageHeader,
  Select,
} from "@/components/ui/primitives";
import { useWorkspace } from "@/components/WorkspaceProvider";
import type { DayStatus, ShiftWindow } from "@/lib/types";
import {
  DAY_NAMES_SHORT,
  cn,
  formatLongDate,
  formatMonthYear,
  getDayOfWeek,
  getMonthDates,
} from "@/lib/utils";
import { computeBrandProcessCoverageGrid } from "@/lib/scheduling/validator";

type Perspective = "company" | "pod" | "brand" | "process" | "employee";

const STATUS_STYLES: Record<
  DayStatus,
  { short: string; label: string; cls: string }
> = {
  working: {
    short: "W",
    label: "Working",
    cls: "bg-[#EBF1EE] text-[#2F4F42] border-[#C8D9D0]",
  },
  weekly_off: {
    short: "WO",
    label: "Weekly Off",
    cls: "bg-[#EFECE6] text-[#5C5850] border-[#D5CFC2]",
  },
  leave: {
    short: "LV",
    label: "Leave",
    cls: "bg-[#FEF6E6] text-[#9A5B13] border-[#F0D9A8]",
  },
  comp_off: {
    short: "CO",
    label: "Comp-Off",
    cls: "bg-[#EBF1F5] text-[#35546B] border-[#C8D8E4]",
  },
  holiday: {
    short: "HL",
    label: "Holiday",
    cls: "bg-[#F3F4E8] text-[#555C30] border-[#DCE0C4]",
  },
  not_required: {
    short: "NR",
    label: "Not Required",
    cls: "bg-[#F7F6F3] text-[#8A8D8A] border-[#E6E2D8]",
  },
};

function RosterPlannerInner() {
  const searchParams = useSearchParams();
  const initialPodId = searchParams.get("podId") ?? "";
  const initialBrandId = searchParams.get("brandId") ?? "";
  const initialEmpId = searchParams.get("employeeId") ?? "";

  const {
    dataset,
    refresh,
    notify,
    selectedYear,
    selectedMonth,
    setMonthYear,
  } = useWorkspace();

  const [perspective, setPerspective] = useState<Perspective>(
    initialEmpId
      ? "employee"
      : initialBrandId
        ? "brand"
        : initialPodId
          ? "pod"
          : "company"
  );
  const [podFilter, setPodFilter] = useState(initialPodId);
  const [brandFilter, setBrandFilter] = useState(initialBrandId);
  const [processFilter, setProcessFilter] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState(
    initialEmpId || dataset.employees[0]?.id || ""
  );
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>("");
  const [busy, setBusy] = useState(false);

  // Edit cell modal
  const [editTarget, setEditTarget] = useState<{
    employeeId: string;
    dateStr: string;
  } | null>(null);
  const [editStatus, setEditStatus] = useState<DayStatus>("working");
  const [editNotes, setEditNotes] = useState("");
  const [editAssigns, setEditAssigns] = useState<
    Array<{
      brand_id: string;
      process_id: string;
      shift_window: ShiftWindow;
      is_backup_fill: boolean;
    }>
  >([]);

  const periodsForMonth = useMemo(
    () =>
      dataset.roster_periods
        .filter((p) => p.year === selectedYear && p.month === selectedMonth)
        .sort((a, b) => b.version - a.version),
    [dataset.roster_periods, selectedYear, selectedMonth]
  );

  const activePeriod = useMemo(() => {
    if (selectedPeriodId) {
      const found = periodsForMonth.find((p) => p.id === selectedPeriodId);
      if (found) return found;
    }
    return periodsForMonth[0] ?? null;
  }, [periodsForMonth, selectedPeriodId]);

  const dates = useMemo(
    () => getMonthDates(selectedYear, selectedMonth),
    [selectedYear, selectedMonth]
  );

  const podMap = useMemo(
    () => new Map(dataset.pods.map((p) => [p.id, p])),
    [dataset.pods]
  );
  const brandMap = useMemo(
    () => new Map(dataset.brands.map((b) => [b.id, b])),
    [dataset.brands]
  );
  const procMap = useMemo(
    () => new Map(dataset.processes.map((p) => [p.id, p])),
    [dataset.processes]
  );
  const empMap = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e])),
    [dataset.employees]
  );

  const periodEntries = useMemo(
    () =>
      activePeriod
        ? dataset.roster_entries.filter(
            (e) => e.roster_period_id === activePeriod.id
          )
        : [],
    [dataset.roster_entries, activePeriod]
  );

  const periodAssigns = useMemo(
    () =>
      activePeriod
        ? dataset.roster_assignments.filter(
            (a) => a.roster_period_id === activePeriod.id
          )
        : [],
    [dataset.roster_assignments, activePeriod]
  );

  const entryMap = useMemo(
    () =>
      new Map(periodEntries.map((e) => [`${e.employee_id}::${e.roster_date}`, e])),
    [periodEntries]
  );

  const assignByEmpDate = useMemo(() => {
    const map = new Map<string, typeof periodAssigns>();
    for (const a of periodAssigns) {
      const key = `${a.employee_id}::${a.roster_date}`;
      const list = map.get(key) ?? [];
      list.push(a);
      map.set(key, list);
    }
    return map;
  }, [periodAssigns]);

  const coverageGrid = useMemo(() => {
    if (!activePeriod) return [];
    return computeBrandProcessCoverageGrid({
      year: activePeriod.year,
      month: activePeriod.month,
      employees: dataset.employees,
      brands: dataset.brands,
      processes: dataset.processes,
      brand_processes: dataset.brand_processes,
      working_rules: dataset.working_rules,
      employee_skills: dataset.employee_skills,
      employee_assignments: dataset.employee_assignments,
      employee_availability: dataset.employee_availability,
      leave_requests: dataset.leave_requests,
      public_holidays: dataset.public_holidays,
      roster_entries: periodEntries,
      roster_assignments: periodAssigns,
    });
  }, [activePeriod, dataset, periodEntries, periodAssigns]);

  const displayedEmployees = useMemo(() => {
    return dataset.employees
      .filter((e) => e.employment_status === "active")
      .filter((e) => {
        if (perspective === "pod" && podFilter && e.pod_id !== podFilter)
          return false;
        if (perspective === "company" && podFilter && e.pod_id !== podFilter)
          return false;
        if (perspective === "brand" || brandFilter) {
          const bId = brandFilter || dataset.brands[0]?.id;
          const matchesConfigured = dataset.employee_assignments.some(
            (ea) => ea.is_active && ea.employee_id === e.id && ea.brand_id === bId
          );
          const matchesPeriod = periodAssigns.some(
            (pa) => pa.employee_id === e.id && pa.brand_id === bId
          );
          if (!matchesConfigured && !matchesPeriod) return false;
        }
        if (perspective === "process" || processFilter) {
          const pId = processFilter || dataset.processes[0]?.id;
          const matchesConfigured = dataset.employee_assignments.some(
            (ea) => ea.is_active && ea.employee_id === e.id && ea.process_id === pId
          );
          const matchesPeriod = periodAssigns.some(
            (pa) => pa.employee_id === e.id && pa.process_id === pId
          );
          if (!matchesConfigured && !matchesPeriod) return false;
        }
        if (perspective === "employee" && employeeFilter && e.id !== employeeFilter) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.employee_code.localeCompare(b.employee_code));
  }, [
    dataset.employees,
    dataset.brands,
    dataset.processes,
    dataset.employee_assignments,
    perspective,
    podFilter,
    brandFilter,
    processFilter,
    employeeFilter,
    periodAssigns,
  ]);

  const handleGenerate = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/rosters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate",
          year: selectedYear,
          month: selectedMonth,
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      await refresh();
      setSelectedPeriodId(json.period.id);
      notify(
        json.validation.is_valid ? "sage" : "warn",
        `Generated ${json.period.name} — ${json.validation.coverage_score}% coverage (${json.validation.hard_conflict_count} hard conflict(s)).`
      );
    } catch (err) {
      notify("critical", err instanceof Error ? err.message : "Generation failed");
    } finally {
      setBusy(false);
    }
  };

  const handleValidate = async () => {
    if (!activePeriod) return;
    setBusy(true);
    try {
      const res = await fetch("/api/rosters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "revalidate",
          roster_period_id: activePeriod.id,
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      await refresh();
      notify(
        json.validation.is_valid ? "sage" : "warn",
        `Validation complete: ${json.validation.coverage_score}% coverage, ${json.validation.hard_conflict_count} hard conflict(s).`
      );
    } catch (err) {
      notify("critical", err instanceof Error ? err.message : "Validation failed");
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async () => {
    if (!activePeriod) return;
    setBusy(true);
    try {
      const res = await fetch("/api/rosters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "publish",
          roster_period_id: activePeriod.id,
          published_by: "Operations Manager",
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        notify("critical", json.error);
        return;
      }
      await refresh();
      notify("sage", `${activePeriod.name} validated and published.`);
    } catch (err) {
      notify("critical", err instanceof Error ? err.message : "Publish failed");
    } finally {
      setBusy(false);
    }
  };

  const openCellEditor = (employeeId: string, dateStr: string) => {
    const entry = entryMap.get(`${employeeId}::${dateStr}`);
    const assigns = assignByEmpDate.get(`${employeeId}::${dateStr}`) ?? [];
    setEditTarget({ employeeId, dateStr });
    setEditStatus(entry?.day_status ?? "working");
    setEditNotes(entry?.notes ?? "");
    setEditAssigns(
      assigns.map((a) => ({
        brand_id: a.brand_id,
        process_id: a.process_id,
        shift_window: a.shift_window,
        is_backup_fill: a.is_backup_fill,
      }))
    );
  };

  const saveCellEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePeriod || !editTarget) return;
    setBusy(true);
    try {
      const res = await fetch("/api/rosters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_entry",
          roster_period_id: activePeriod.id,
          employee_id: editTarget.employeeId,
          roster_date: editTarget.dateStr,
          day_status: editStatus,
          notes: editNotes,
          assignments: editStatus === "working" ? editAssigns : [],
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      await refresh();
      setEditTarget(null);
      notify(
        json.validation.is_valid ? "sage" : "warn",
        `Entry updated and roster revalidated (${json.validation.coverage_score}% coverage, ${json.validation.hard_conflict_count} hard conflict(s)).`
      );
    } catch (err) {
      notify("critical", err instanceof Error ? err.message : "Failed to update entry");
    } finally {
      setBusy(false);
    }
  };

  const exportUrl = (fmt: "csv" | "xlsx") => {
    const p = new URLSearchParams({
      kind: "roster",
      format: fmt,
      year: String(selectedYear),
      month: String(selectedMonth),
    });
    if (podFilter) p.set("podId", podFilter);
    if (brandFilter) p.set("brandId", brandFilter);
    if (processFilter) p.set("processId", processFilter);
    return `/api/export?${p.toString()}`;
  };

  const effectiveBrandId = brandFilter || dataset.brands[0]?.id || "";
  const effectiveProcessId = processFilter || dataset.processes[0]?.id || "";

  return (
    <div className="space-y-5">
      <PageHeader
        title="Monthly Roster Planner"
        description="Deterministic constraint-based roster generation, 5 stakeholder perspectives, manual cell editing, validation, and export."
        actions={
          <div className="flex flex-wrap items-center gap-2">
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
            <Button variant="outline" onClick={handleValidate} disabled={busy || !activePeriod}>
              <ShieldCheck className="h-4 w-4" />
              Validate
            </Button>
            <Button variant="secondary" onClick={handleGenerate} disabled={busy}>
              <RefreshCw className={cn("h-4 w-4", busy && "animate-spin")} />
              {activePeriod ? "Regenerate Draft" : "Generate Roster"}
            </Button>
            <Button
              onClick={handlePublish}
              disabled={
                busy ||
                !activePeriod ||
                activePeriod.status === "published" ||
                !activePeriod.is_valid
              }
              title={
                activePeriod && !activePeriod.is_valid
                  ? "Resolve all hard conflicts before publishing"
                  : undefined
              }
            >
              <Play className="h-4 w-4" />
              {activePeriod?.status === "published" ? "Published" : "Publish"}
            </Button>
          </div>
        }
      />

      {/* Period Selector + Validation Status Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E6E2D8] bg-white p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <Select
            aria-label="Roster Year"
            className="w-24"
            value={String(selectedYear)}
            onChange={(e) => {
              setSelectedPeriodId("");
              setMonthYear(Number(e.target.value), selectedMonth);
            }}
          >
            <option value="2026">2026</option>
            <option value="2027">2027</option>
          </Select>
          <Select
            aria-label="Roster Month"
            className="w-36"
            value={String(selectedMonth)}
            onChange={(e) => {
              setSelectedPeriodId("");
              setMonthYear(selectedYear, Number(e.target.value));
            }}
          >
            {[
              "January",
              "February",
              "March",
              "April",
              "May",
              "June",
              "July",
              "August",
              "September",
              "October",
              "November",
              "December",
            ].map((mName, idx) => (
              <option key={mName} value={String(idx + 1)}>
                {mName}
              </option>
            ))}
          </Select>

          {periodsForMonth.length > 0 && (
            <Select
              aria-label="Roster Version"
              className="w-56"
              value={activePeriod?.id ?? ""}
              onChange={(e) => setSelectedPeriodId(e.target.value)}
            >
              {periodsForMonth.map((p) => (
                <option key={p.id} value={p.id}>
                  v{p.version} · {p.status.toUpperCase()} ({p.coverage_score}%)
                </option>
              ))}
            </Select>
          )}
        </div>

        {activePeriod && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge
              tone={
                activePeriod.status === "published"
                  ? "sage"
                  : activePeriod.is_valid
                    ? "info"
                    : "warn"
              }
            >
              {activePeriod.status === "published" && <Lock className="h-3 w-3" />}
              {activePeriod.status.toUpperCase()}
            </Badge>
            <Badge tone={activePeriod.is_valid ? "sage" : "critical"}>
              {activePeriod.is_valid ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : (
                <AlertTriangle className="h-3 w-3" />
              )}
              {activePeriod.hard_conflict_count} Hard · {activePeriod.soft_conflict_count} Soft
            </Badge>
            <span className="font-mono font-semibold text-[#1E2421]">
              {activePeriod.coverage_score}% Coverage
            </span>
          </div>
        )}
      </div>

      {activePeriod && activePeriod.hard_conflict_count > 0 && (
        <Banner
          tone="critical"
          title="Unresolved Hard Constraints"
          message={`${activePeriod.hard_conflict_count} hard conflict(s) detected (e.g., ${
            activePeriod.validation_summary.conflicts.find((c) => c.is_hard)?.message ??
            "coverage gap"
          }). Publication is blocked until resolved.`}
        />
      )}

      {activePeriod?.status === "published" && (
        <Banner
          tone="info"
          title="Published Baseline Preserved"
          message="Published rosters are locked for audit history. Click Regenerate Draft to create a new editable version without overwriting this published baseline."
        />
      )}

      {/* 5 Perspectives Switcher + Perspective Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1 rounded-md border border-[#D5CFC2] bg-white p-1">
          {(
            [
              ["company", "Company-Wide"],
              ["pod", "Pod-Wise"],
              ["brand", "Brand-Wise"],
              ["process", "Process-Wise"],
              ["employee", "Employee-Wise"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setPerspective(key)}
              className={cn(
                "rounded px-3 py-1.5 text-xs font-medium transition-colors",
                perspective === key
                  ? "bg-[#3F5E51] text-white"
                  : "text-[#5C6460] hover:text-[#1E2421]"
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(perspective === "company" || perspective === "pod") && (
            <Select
              aria-label="Pod filter"
              className="w-52"
              value={podFilter}
              onChange={(e) => setPodFilter(e.target.value)}
            >
              <option value="">All Pods</option>
              {dataset.pods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          )}
          {perspective === "brand" && (
            <Select
              aria-label="Brand filter"
              className="w-52"
              value={effectiveBrandId}
              onChange={(e) => setBrandFilter(e.target.value)}
            >
              {dataset.brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          )}
          {perspective === "process" && (
            <Select
              aria-label="Process filter"
              className="w-52"
              value={effectiveProcessId}
              onChange={(e) => setProcessFilter(e.target.value)}
            >
              {dataset.processes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </Select>
          )}
          {perspective === "employee" && (
            <Select
              aria-label="Employee filter"
              className="w-60"
              value={employeeFilter}
              onChange={(e) => setEmployeeFilter(e.target.value)}
            >
              {dataset.employees
                .filter((e) => e.employment_status === "active")
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.full_name} ({e.employee_code})
                  </option>
                ))}
            </Select>
          )}
        </div>
      </div>

      {/* Brand-wise or Process-wise Daily Coverage Strip */}
      {activePeriod && (perspective === "brand" || perspective === "process") && (
        <Card>
          <CardHeader>
            <CardTitle>
              {perspective === "brand"
                ? `${brandMap.get(effectiveBrandId)?.name ?? "Brand"} Daily Process Coverage`
                : `${procMap.get(effectiveProcessId)?.name ?? "Process"} Brand Coverage`}
            </CardTitle>
            <Link
              href="/risk-center"
              className="text-xs font-medium text-[#3F5E51] hover:underline"
            >
              Inspect Gaps in Risk Center
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="roster-scroll overflow-x-auto">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead className="border-b border-[#EFECE4] bg-[#FAF9F6] text-[#5C6460]">
                  <tr>
                    <th className="sticky left-0 z-10 min-w-[160px] bg-[#FAF9F6] px-3 py-2 font-medium border-r border-[#EFECE4]">
                      {perspective === "brand" ? "Process" : "Brand"}
                    </th>
                    {dates.map((d) => (
                      <th
                        key={d}
                        className="min-w-[36px] px-1 py-2 text-center font-mono font-medium"
                      >
                        {Number(d.slice(8, 10))}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE4]">
                  {(perspective === "brand"
                    ? dataset.brand_processes
                        .filter(
                          (bp) => bp.brand_id === effectiveBrandId && bp.is_active
                        )
                        .map((bp) => ({
                          key: bp.process_id,
                          label: procMap.get(bp.process_id)?.name ?? "Process",
                          cells: coverageGrid.filter(
                            (c) =>
                              c.brand_id === effectiveBrandId &&
                              c.process_id === bp.process_id
                          ),
                        }))
                    : dataset.brand_processes
                        .filter(
                          (bp) =>
                            bp.process_id === effectiveProcessId && bp.is_active
                        )
                        .map((bp) => ({
                          key: bp.brand_id,
                          label: brandMap.get(bp.brand_id)?.name ?? "Brand",
                          cells: coverageGrid.filter(
                            (c) =>
                              c.brand_id === bp.brand_id &&
                              c.process_id === effectiveProcessId
                          ),
                        }))
                  ).map((row) => (
                    <tr key={row.key}>
                      <td className="sticky left-0 z-10 bg-white px-3 py-2 font-medium border-r border-[#EFECE4]">
                        {row.label}
                      </td>
                      {dates.map((d) => {
                        const c = row.cells.find((x) => x.date === d);
                        if (!c || !c.is_operating) {
                          return (
                            <td
                              key={d}
                              className="p-1 text-center text-[#8A8D8A] bg-[#FAF9F6]"
                              title={c?.holiday_name ?? "Non-operating"}
                            >
                              {c?.is_holiday ? "H" : "·"}
                            </td>
                          );
                        }
                        return (
                          <td
                            key={d}
                            className={cn(
                              "p-1 text-center font-mono font-semibold",
                              c.gap === 0
                                ? "bg-[#EBF1EE] text-[#2F4F42]"
                                : "bg-[#FDF0F0] text-[#A83232]"
                            )}
                            title={`${c.date}: ${c.actual_staff}/${c.required_staff}`}
                          >
                            {c.actual_staff}/{c.required_staff}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* No roster yet state */}
      {!activePeriod ? (
        <Card>
          <CardContent className="py-10 text-center space-y-3">
            <p className="text-sm font-medium text-[#1E2421]">
              No roster generated yet for {formatMonthYear(selectedYear, selectedMonth)}.
            </p>
            <Button onClick={handleGenerate} disabled={busy}>
              Generate Monthly Roster
            </Button>
          </CardContent>
        </Card>
      ) : perspective === "employee" && displayedEmployees[0] ? (
        /* Individual Employee Monthly Calendar Perspective */
        <Card>
          <CardHeader>
            <div>
              <CardTitle>
                {displayedEmployees[0].full_name} (
                {displayedEmployees[0].employee_code}) —{" "}
                {formatMonthYear(selectedYear, selectedMonth)}
              </CardTitle>
              <p className="text-xs text-[#5C6460]">
                {podMap.get(displayedEmployees[0].pod_id)?.name} · Capacity:{" "}
                {displayedEmployees[0].max_daily_workload}u/day · Click any date to
                modify assignment or weekly off.
              </p>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-7">
              {dates.map((d) => {
                const emp = displayedEmployees[0];
                const entry = entryMap.get(`${emp.id}::${d}`);
                const assigns = assignByEmpDate.get(`${emp.id}::${d}`) ?? [];
                const st = entry?.day_status ?? "not_required";
                const meta = STATUS_STYLES[st];
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => openCellEditor(emp.id, d)}
                    className={cn(
                      "flex min-h-[88px] flex-col justify-between rounded-md border p-2.5 text-left transition-colors hover:border-[#3F5E51]",
                      meta.cls
                    )}
                  >
                    <div className="flex w-full items-center justify-between text-[11px] font-mono font-semibold">
                      <span>
                        {Number(d.slice(8, 10))} {DAY_NAMES_SHORT[getDayOfWeek(d)]}
                      </span>
                      <span>{meta.short}</span>
                    </div>
                    <div className="mt-1.5 space-y-0.5 text-[11px]">
                      {assigns.length > 0 ? (
                        assigns.map((a) => (
                          <div key={a.id} className="truncate font-medium">
                            {brandMap.get(a.brand_id)?.code}:
                            {procMap.get(a.process_id)?.code}
                            {a.is_backup_fill ? " (B)" : ""}
                          </div>
                        ))
                      ) : (
                        <div className="opacity-80">{meta.label}</div>
                      )}
                    </div>
                    <div className="mt-1 text-[10px] font-mono opacity-75">
                      Load: {entry?.total_workload ?? 0}u
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Desktop & Tablet Monthly Grid */}
          <Card className="hidden md:block">
            <CardHeader>
              <div className="flex flex-wrap items-center gap-3">
                <CardTitle>
                  Schedule Matrix ({displayedEmployees.length} employees)
                </CardTitle>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(STATUS_STYLES).map(([k, v]) => (
                    <span
                      key={k}
                      className={cn(
                        "rounded border px-1.5 py-0.5 text-[10px] font-medium",
                        v.cls
                      )}
                    >
                      {v.short} = {v.label}
                    </span>
                  ))}
                </div>
              </div>
              <span className="text-[11px] text-[#5C6460]">
                Click any cell to edit status or allocations
              </span>
            </CardHeader>
            <CardContent className="p-0">
              <div className="roster-scroll overflow-x-auto">
                <table className="w-full border-collapse text-left text-[11px]">
                  <thead className="border-b border-[#EFECE4] bg-[#FAF9F6] text-[#5C6460]">
                    <tr>
                      <th className="sticky left-0 z-20 min-w-[190px] bg-[#FAF9F6] px-3 py-2.5 font-medium border-r border-[#EFECE4]">
                        Employee
                      </th>
                      {dates.map((d) => {
                        const dow = getDayOfWeek(d);
                        return (
                          <th
                            key={d}
                            className={cn(
                              "min-w-[38px] px-1 py-2 text-center font-mono font-medium border-r border-[#EFECE4]",
                              dow === 0 && "bg-[#F4F2ED]"
                            )}
                          >
                            <div>{Number(d.slice(8, 10))}</div>
                            <div className="text-[9px] font-normal">
                              {DAY_NAMES_SHORT[dow].slice(0, 2)}
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE4]">
                    {displayedEmployees.map((emp) => (
                      <tr key={emp.id} className="hover:bg-[#FAF9F6]">
                        <td className="sticky left-0 z-10 bg-white px-3 py-2 border-r border-[#EFECE4]">
                          <div className="font-semibold text-[#1E2421] truncate max-w-[175px]">
                            {emp.full_name}
                          </div>
                          <div className="text-[10px] text-[#5C6460] font-mono">
                            {emp.employee_code} · {podMap.get(emp.pod_id)?.code}
                          </div>
                        </td>
                        {dates.map((d) => {
                          const entry = entryMap.get(`${emp.id}::${d}`);
                          const assigns = assignByEmpDate.get(`${emp.id}::${d}`) ?? [];
                          const st = entry?.day_status ?? "not_required";
                          const meta = STATUS_STYLES[st];
                          const titleText =
                            assigns.length > 0
                              ? assigns
                                  .map(
                                    (a) =>
                                      `${brandMap.get(a.brand_id)?.name} (${procMap.get(a.process_id)?.code})`
                                  )
                                  .join(", ")
                              : meta.label;
                          return (
                            <td
                              key={d}
                              className="p-0.5 text-center border-r border-[#EFECE4]"
                            >
                              <button
                                type="button"
                                onClick={() => openCellEditor(emp.id, d)}
                                title={`${emp.full_name} · ${d}: ${titleText}`}
                                className={cn(
                                  "flex h-8 w-full flex-col items-center justify-center rounded border text-[10px] font-mono font-semibold transition-opacity hover:opacity-80",
                                  meta.cls,
                                  entry?.is_manual_override &&
                                    "ring-1 ring-[#3F5E51]"
                                )}
                              >
                                <span>{meta.short}</span>
                                {assigns.length > 0 && (
                                  <span className="text-[8px] leading-none opacity-80">
                                    {assigns.length}p
                                  </span>
                                )}
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* Mobile Employee-Centric Card View (<md) */}
          <div className="space-y-3 md:hidden">
            {displayedEmployees.map((emp) => {
              const empEntries = dates.map((d) => ({
                date: d,
                entry: entryMap.get(`${emp.id}::${d}`),
                assigns: assignByEmpDate.get(`${emp.id}::${d}`) ?? [],
              }));
              const workDays = empEntries.filter(
                (x) => x.entry?.day_status === "working"
              ).length;
              const offDays = empEntries.filter(
                (x) => x.entry?.day_status === "weekly_off"
              ).length;

              return (
                <Card key={emp.id}>
                  <CardHeader>
                    <div>
                      <CardTitle>{emp.full_name}</CardTitle>
                      <p className="text-[11px] text-[#5C6460]">
                        {emp.employee_code} · {podMap.get(emp.pod_id)?.code} ·{" "}
                        {workDays}W / {offDays}WO
                      </p>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-7 gap-1">
                      {empEntries.map(({ date, entry }) => {
                        const st = entry?.day_status ?? "not_required";
                        const meta = STATUS_STYLES[st];
                        return (
                          <button
                            key={date}
                            type="button"
                            onClick={() => openCellEditor(emp.id, date)}
                            className={cn(
                              "flex flex-col items-center rounded border py-1 text-[10px] font-mono",
                              meta.cls
                            )}
                          >
                            <span className="font-semibold">
                              {Number(date.slice(8, 10))}
                            </span>
                            <span>{meta.short}</span>
                          </button>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {/* Manual Cell Edit Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={
          editTarget
            ? `Edit Schedule — ${empMap.get(editTarget.employeeId)?.full_name ?? ""}`
            : ""
        }
        subtitle={
          editTarget
            ? `${formatLongDate(editTarget.dateStr)} · Changes trigger full roster validation`
            : undefined
        }
      >
        {editTarget && (
          <form onSubmit={saveCellEdit} className="space-y-4">
            {activePeriod?.status === "published" && (
              <Banner
                tone="warn"
                message="This roster is published and read-only. Regenerate a draft version to make manual edits."
              />
            )}
            <div>
              <FieldLabel>Day Status</FieldLabel>
              <Select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as DayStatus)}
                disabled={activePeriod?.status === "published"}
              >
                <option value="working">Working</option>
                <option value="weekly_off">Weekly Off</option>
                <option value="leave">Leave</option>
                <option value="comp_off">Comp-Off</option>
                <option value="holiday">Holiday</option>
                <option value="not_required">Not Required</option>
              </Select>
            </div>

            {editStatus === "working" && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <FieldLabel>Brand &amp; Process Allocations</FieldLabel>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={activePeriod?.status === "published"}
                    onClick={() => {
                      const b = dataset.brands[0];
                      const p = dataset.processes[0];
                      if (!b || !p) return;
                      setEditAssigns((prev) => [
                        ...prev,
                        {
                          brand_id: b.id,
                          process_id: p.id,
                          shift_window: "full_day",
                          is_backup_fill: false,
                        },
                      ]);
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Allocation
                  </Button>
                </div>

                <div className="space-y-2">
                  {editAssigns.length === 0 ? (
                    <p className="text-xs text-[#5C6460]">
                      No brand/process allocations (standby day).
                    </p>
                  ) : (
                    editAssigns.map((a, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 gap-2 rounded-md border border-[#E6E2D8] bg-[#FAF9F6] p-2 sm:grid-cols-12"
                      >
                        <div className="sm:col-span-5">
                          <Select
                            value={a.brand_id}
                            disabled={activePeriod?.status === "published"}
                            onChange={(e) =>
                              setEditAssigns((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, brand_id: e.target.value } : x
                                )
                              )
                            }
                          >
                            {dataset.brands.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name}
                              </option>
                            ))}
                          </Select>
                        </div>
                        <div className="sm:col-span-3">
                          <Select
                            value={a.process_id}
                            disabled={activePeriod?.status === "published"}
                            onChange={(e) =>
                              setEditAssigns((prev) =>
                                prev.map((x, i) =>
                                  i === idx ? { ...x, process_id: e.target.value } : x
                                )
                              )
                            }
                          >
                            {dataset.processes.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.code}
                              </option>
                            ))}
                          </Select>
                        </div>
                        <div className="sm:col-span-3">
                          <Select
                            value={a.shift_window}
                            disabled={activePeriod?.status === "published"}
                            onChange={(e) =>
                              setEditAssigns((prev) =>
                                prev.map((x, i) =>
                                  i === idx
                                    ? {
                                        ...x,
                                        shift_window: e.target
                                          .value as ShiftWindow,
                                      }
                                    : x
                                )
                              )
                            }
                          >
                            <option value="full_day">Full Day</option>
                            <option value="morning">Morning</option>
                            <option value="evening">Evening</option>
                          </Select>
                        </div>
                        <div className="sm:col-span-1 flex items-center justify-end">
                          <button
                            type="button"
                            disabled={activePeriod?.status === "published"}
                            onClick={() =>
                              setEditAssigns((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            className="rounded p-1 text-[#A83232] hover:bg-[#FDF0F0]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            <div>
              <FieldLabel>Override Notes</FieldLabel>
              <Input
                value={editNotes}
                disabled={activePeriod?.status === "published"}
                onChange={(e) => setEditNotes(e.target.value)}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditTarget(null)}
              >
                Close
              </Button>
              {activePeriod?.status !== "published" && (
                <Button type="submit" disabled={busy}>
                  {busy ? "Validating..." : "Save & Revalidate"}
                </Button>
              )}
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

export default function RosterPlannerPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-[#5C6460]">Loading roster planner...</div>}>
      <RosterPlannerInner />
    </Suspense>
  );
}
