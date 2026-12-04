"use client";

import React, { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  UserPlus,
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
  PageHeader,
  Select,
} from "@/components/ui/primitives";
import { useWorkspace } from "@/components/WorkspaceProvider";
import type {
  SimulationChangeInput,
  SimulationChangeType,
  SimulationResult,
} from "@/lib/types";
import { cn, formatLongDate, formatMonthYear } from "@/lib/utils";

function SimulatorInner() {
  const searchParams = useSearchParams();
  const initialEmpId = searchParams.get("employeeId") ?? "";

  const {
    dataset,
    refresh,
    notify,
    selectedYear,
    selectedMonth,
    setMonthYear,
  } = useWorkspace();

  const periodsForMonth = useMemo(
    () =>
      dataset.roster_periods
        .filter((p) => p.year === selectedYear && p.month === selectedMonth)
        .sort((a, b) => b.version - a.version),
    [dataset.roster_periods, selectedYear, selectedMonth]
  );

  const [basePeriodId, setBasePeriodId] = useState(
    periodsForMonth[0]?.id ?? dataset.roster_periods[0]?.id ?? ""
  );
  const activeBasePeriod = useMemo(
    () =>
      periodsForMonth.find((p) => p.id === basePeriodId) ??
      periodsForMonth[0] ??
      dataset.roster_periods[0] ??
      null,
    [periodsForMonth, basePeriodId, dataset.roster_periods]
  );

  const defaultEmpId =
    initialEmpId ||
    dataset.employees.find((e) => e.employee_code === "EMP-006")?.id ||
    dataset.employees[0]?.id ||
    "";

  const [scenarioName, setScenarioName] = useState(
    "Single-Employee Brand Absence Continuity Test"
  );
  const [changeDraft, setChangeDraft] = useState<SimulationChangeInput>({
    change_type: "employee_unavailable",
    employee_id: defaultEmpId,
    start_date: "2026-12-14",
    end_date: "2026-12-14",
    brand_id: dataset.brands[0]?.id ?? "",
    process_id: dataset.processes[0]?.id ?? "",
    min_daily_staff: 2,
    old_weekly_off_date: "2026-12-13",
    new_weekly_off_date: "2026-12-14",
    target_employee_id: dataset.employees[1]?.id ?? "",
    date: "2026-12-14",
  });

  const [changes, setChanges] = useState<SimulationChangeInput[]>([]);
  const [acceptedReplacements, setAcceptedReplacements] = useState<
    Array<{
      date: string;
      brand_id: string;
      process_id: string;
      employee_id: string;
    }>
  >([]);
  const [scenarioId, setScenarioId] = useState<string | undefined>(undefined);
  const [simResult, setSimResult] = useState<SimulationResult | null>(null);
  const [busy, setBusy] = useState(false);

  const empMap = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e])),
    [dataset.employees]
  );
  const brandMap = useMemo(
    () => new Map(dataset.brands.map((b) => [b.id, b])),
    [dataset.brands]
  );

  const executeSimulation = async (
    nextChanges: SimulationChangeInput[],
    nextReplacements: typeof acceptedReplacements
  ) => {
    if (!activeBasePeriod) return;
    setBusy(true);
    try {
      const res = await fetch("/api/simulator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "simulate",
          roster_period_id: activeBasePeriod.id,
          scenario_id: scenarioId,
          scenario_name: scenarioName,
          changes: nextChanges,
          accepted_replacements: nextReplacements,
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      setScenarioId(json.scenario_id);
      setSimResult(json.simulation);
    } catch (err) {
      notify("critical", err instanceof Error ? err.message : "Simulation failed");
    } finally {
      setBusy(false);
    }
  };

  const handleAddChangeAndSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: SimulationChangeInput = {
      change_type: changeDraft.change_type,
      ...(changeDraft.change_type === "employee_leave" ||
      changeDraft.change_type === "employee_unavailable"
        ? {
            employee_id: changeDraft.employee_id,
            start_date: changeDraft.start_date,
            end_date: changeDraft.end_date,
          }
        : {}),
      ...(changeDraft.change_type === "weekly_off_change"
        ? {
            employee_id: changeDraft.employee_id,
            old_weekly_off_date: changeDraft.old_weekly_off_date,
            new_weekly_off_date: changeDraft.new_weekly_off_date,
          }
        : {}),
      ...(changeDraft.change_type === "new_brand_requirement" ||
      changeDraft.change_type === "increase_min_staff"
        ? {
            brand_id: changeDraft.brand_id,
            process_id: changeDraft.process_id,
            min_daily_staff: Number(changeDraft.min_daily_staff ?? 2),
            date: changeDraft.date || undefined,
          }
        : {}),
      ...(changeDraft.change_type === "reassign_employee"
        ? {
            employee_id: changeDraft.employee_id,
            brand_id: changeDraft.brand_id,
            process_id: changeDraft.process_id,
            target_employee_id: changeDraft.target_employee_id,
            date: changeDraft.date,
          }
        : {}),
    };
    const nextChanges = [...changes, cleaned];
    setChanges(nextChanges);
    await executeSimulation(nextChanges, acceptedReplacements);
  };

  const handleQuickPresetVelora = async () => {
    const priya = dataset.employees.find((e) => e.employee_code === "EMP-006");
    if (!priya) return;
    const preset: SimulationChangeInput = {
      change_type: "employee_unavailable",
      employee_id: priya.id,
      start_date: "2026-12-14",
      end_date: "2026-12-14",
    };
    setScenarioName("Velora Botanics — Priya Sharma Unavailable Dec 14");
    setChanges([preset]);
    setAcceptedReplacements([]);
    await executeSimulation([preset], []);
  };

  const handleStageBackup = async (rep: {
    date: string;
    brand_id: string;
    process_id: string;
    employee_id: string;
  }) => {
    const nextReps = [...acceptedReplacements, rep];
    setAcceptedReplacements(nextReps);
    await executeSimulation(changes, nextReps);
  };

  const handleApplyChanges = async () => {
    if (!activeBasePeriod || !simResult) return;
    setBusy(true);
    try {
      const res = await fetch("/api/simulator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "apply",
          roster_period_id: activeBasePeriod.id,
          scenario_id: scenarioId,
          scenario_name: scenarioName,
          changes,
          accepted_replacements: acceptedReplacements,
        }),
      });
      const json = await res.json();
      if (!json.ok) {
        notify("critical", json.error);
        return;
      }
      await refresh();
      notify(
        "sage",
        "Validated simulation changes applied to roster! Published baselines were preserved."
      );
      setChanges([]);
      setAcceptedReplacements([]);
      setSimResult(null);
      setScenarioId(undefined);
    } catch (err) {
      notify("critical", err instanceof Error ? err.message : "Failed to apply scenario");
    } finally {
      setBusy(false);
    }
  };

  const handleDiscard = async () => {
    if (scenarioId && activeBasePeriod) {
      await fetch("/api/simulator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "discard",
          roster_period_id: activeBasePeriod.id,
          scenario_id: scenarioId,
        }),
      });
    }
    setChanges([]);
    setAcceptedReplacements([]);
    setSimResult(null);
    setScenarioId(undefined);
    notify("info", "Simulation scenario discarded; live roster unchanged.");
  };

  // Compute modified rows between original and simulated rosters for side-by-side diff
  const entryDiffRows = useMemo(() => {
    if (!simResult) return [];
    const origMap = new Map(
      simResult.original_entries.map((e) => [`${e.employee_id}::${e.roster_date}`, e])
    );
    const diffs: Array<{
      employee_id: string;
      date: string;
      before_status: string;
      before_load: number;
      after_status: string;
      after_load: number;
    }> = [];
    for (const simE of simResult.simulated_entries) {
      const origE = origMap.get(`${simE.employee_id}::${simE.roster_date}`);
      if (
        !origE ||
        origE.day_status !== simE.day_status ||
        origE.total_workload !== simE.total_workload
      ) {
        diffs.push({
          employee_id: simE.employee_id,
          date: simE.roster_date,
          before_status: origE?.day_status ?? "none",
          before_load: origE?.total_workload ?? 0,
          after_status: simE.day_status,
          after_load: simE.total_workload,
        });
      }
    }
    return diffs.slice(0, 20);
  }, [simResult]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="What-If Continuity Simulator"
        description="Model absences, weekly-off swaps, staffing hikes, or reassignments in an isolated sandbox. Evaluate deterministic backup candidates and validate before applying."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={handleQuickPresetVelora} disabled={busy}>
              <Activity className="h-4 w-4" />
              Demo: Velora Single-Staff Absence
            </Button>
            {simResult && (
              <>
                <Button variant="outline" onClick={handleDiscard} disabled={busy}>
                  <RotateCcw className="h-4 w-4" />
                  Discard Scenario
                </Button>
                <Button
                  onClick={handleApplyChanges}
                  disabled={busy || !simResult.can_apply_cleanly}
                  title={
                    !simResult.can_apply_cleanly
                      ? "Resolve remaining hard conflicts with backups before applying"
                      : undefined
                  }
                >
                  <Play className="h-4 w-4" />
                  Apply Validated Changes
                </Button>
              </>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Scenario Builder Left Panel */}
        <Card className="xl:col-span-5">
          <CardHeader>
            <CardTitle>Scenario Builder</CardTitle>
            <Badge tone="info">Sandbox Mode</Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <FieldLabel>Target Month</FieldLabel>
                <Select
                  value={`${selectedYear}-${selectedMonth}`}
                  onChange={(e) => {
                    const [y, m] = e.target.value.split("-").map(Number);
                    setMonthYear(y, m);
                    setSimResult(null);
                  }}
                >
                  <option value="2026-12">December 2026</option>
                  <option value="2026-11">November 2026</option>
                  <option value="2027-01">January 2027</option>
                </Select>
              </div>
              <div>
                <FieldLabel>Base Roster Version</FieldLabel>
                <Select
                  value={activeBasePeriod?.id ?? ""}
                  onChange={(e) => setBasePeriodId(e.target.value)}
                >
                  {periodsForMonth.map((p) => (
                    <option key={p.id} value={p.id}>
                      v{p.version} · {p.status} ({p.coverage_score}%)
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div>
              <FieldLabel>Scenario Name</FieldLabel>
              <Input
                value={scenarioName}
                onChange={(e) => setScenarioName(e.target.value)}
              />
            </div>

            <form
              onSubmit={handleAddChangeAndSimulate}
              className="space-y-3 rounded-md border border-[#E6E2D8] bg-[#FAF9F6] p-3.5"
            >
              <div>
                <FieldLabel>Simulation Change Type</FieldLabel>
                <Select
                  value={changeDraft.change_type}
                  onChange={(e) =>
                    setChangeDraft({
                      ...changeDraft,
                      change_type: e.target.value as SimulationChangeType,
                    })
                  }
                >
                  <option value="employee_unavailable">
                    1. Employee Unavailable
                  </option>
                  <option value="employee_leave">2. Employee Takes Leave</option>
                  <option value="weekly_off_change">3. Weekly-Off Change</option>
                  <option value="new_brand_requirement">
                    4. New Brand Rule
                  </option>
                  <option value="increase_min_staff">
                    5. Increase Min Staffing
                  </option>
                  <option value="reassign_employee">6. Reassign Employee</option>
                </Select>
              </div>

              {(changeDraft.change_type === "employee_unavailable" ||
                changeDraft.change_type === "employee_leave") && (
                <>
                  <div>
                    <FieldLabel>Employee</FieldLabel>
                    <Select
                      value={changeDraft.employee_id}
                      onChange={(e) =>
                        setChangeDraft({
                          ...changeDraft,
                          employee_id: e.target.value,
                        })
                      }
                    >
                      {dataset.employees
                        .filter((e) => e.employment_status === "active")
                        .map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.full_name} ({e.employee_code})
                          </option>
                        ))}
                    </Select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <FieldLabel>Start Date</FieldLabel>
                      <Input
                        type="date"
                        value={changeDraft.start_date}
                        onChange={(e) =>
                          setChangeDraft({
                            ...changeDraft,
                            start_date: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div>
                      <FieldLabel>End Date</FieldLabel>
                      <Input
                        type="date"
                        value={changeDraft.end_date}
                        onChange={(e) =>
                          setChangeDraft({
                            ...changeDraft,
                            end_date: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>
                </>
              )}

              {changeDraft.change_type === "weekly_off_change" && (
                <>
                  <div>
                    <FieldLabel>Employee</FieldLabel>
                    <Select
                      value={changeDraft.employee_id}
                      onChange={(e) =>
                        setChangeDraft({
                          ...changeDraft,
                          employee_id: e.target.value,
                        })
                      }
                    >
                      {dataset.employees
                        .filter((e) => e.employment_status === "active")
                        .map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.full_name} ({e.employee_code})
                          </option>
                        ))}
                    </Select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <FieldLabel>Old Weekly Off Date</FieldLabel>
                      <Input
                        type="date"
                        value={changeDraft.old_weekly_off_date}
                        onChange={(e) =>
                          setChangeDraft({
                            ...changeDraft,
                            old_weekly_off_date: e.target.value,
                          })
                        }
                      />
                    </div>
                    <div>
                      <FieldLabel>New Weekly Off Date</FieldLabel>
                      <Input
                        type="date"
                        value={changeDraft.new_weekly_off_date}
                        onChange={(e) =>
                          setChangeDraft({
                            ...changeDraft,
                            new_weekly_off_date: e.target.value,
                          })
                        }
                      />
                    </div>
                  </div>
                </>
              )}

              {(changeDraft.change_type === "new_brand_requirement" ||
                changeDraft.change_type === "increase_min_staff") && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <FieldLabel>Brand</FieldLabel>
                      <Select
                        value={changeDraft.brand_id}
                        onChange={(e) =>
                          setChangeDraft({
                            ...changeDraft,
                            brand_id: e.target.value,
                          })
                        }
                      >
                        {dataset.brands.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div>
                      <FieldLabel>Process</FieldLabel>
                      <Select
                        value={changeDraft.process_id}
                        onChange={(e) =>
                          setChangeDraft({
                            ...changeDraft,
                            process_id: e.target.value,
                          })
                        }
                      >
                        {dataset.processes.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.code} — {p.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <FieldLabel>New Min Daily Staff</FieldLabel>
                      <Input
                        type="number"
                        min={1}
                        max={10}
                        value={changeDraft.min_daily_staff}
                        onChange={(e) =>
                          setChangeDraft({
                            ...changeDraft,
                            min_daily_staff: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                    <div>
                      <FieldLabel>Specific Date (Optional)</FieldLabel>
                      <Input
                        type="date"
                        value={changeDraft.date ?? ""}
                        onChange={(e) =>
                          setChangeDraft({ ...changeDraft, date: e.target.value })
                        }
                      />
                    </div>
                  </div>
                </>
              )}

              {changeDraft.change_type === "reassign_employee" && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <FieldLabel>From Employee</FieldLabel>
                      <Select
                        value={changeDraft.employee_id}
                        onChange={(e) =>
                          setChangeDraft({
                            ...changeDraft,
                            employee_id: e.target.value,
                          })
                        }
                      >
                        {dataset.employees
                          .filter((e) => e.employment_status === "active")
                          .map((e) => (
                            <option key={e.id} value={e.id}>
                              {e.full_name}
                            </option>
                          ))}
                      </Select>
                    </div>
                    <div>
                      <FieldLabel>To Employee</FieldLabel>
                      <Select
                        value={changeDraft.target_employee_id}
                        onChange={(e) =>
                          setChangeDraft({
                            ...changeDraft,
                            target_employee_id: e.target.value,
                          })
                        }
                      >
                        {dataset.employees
                          .filter((e) => e.employment_status === "active")
                          .map((e) => (
                            <option key={e.id} value={e.id}>
                              {e.full_name}
                            </option>
                          ))}
                      </Select>
                    </div>
                    <div>
                      <FieldLabel>Brand</FieldLabel>
                      <Select
                        value={changeDraft.brand_id}
                        onChange={(e) =>
                          setChangeDraft({
                            ...changeDraft,
                            brand_id: e.target.value,
                          })
                        }
                      >
                        {dataset.brands.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div>
                      <FieldLabel>Process</FieldLabel>
                      <Select
                        value={changeDraft.process_id}
                        onChange={(e) =>
                          setChangeDraft({
                            ...changeDraft,
                            process_id: e.target.value,
                          })
                        }
                      >
                        {dataset.processes.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.code}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                  <div>
                    <FieldLabel>Date</FieldLabel>
                    <Input
                      type="date"
                      value={changeDraft.date ?? ""}
                      onChange={(e) =>
                        setChangeDraft({ ...changeDraft, date: e.target.value })
                      }
                    />
                  </div>
                </>
              )}

              <Button type="submit" className="w-full" disabled={busy}>
                <Plus className="h-4 w-4" />
                {busy ? "Running Simulation..." : "Add Change & Run Simulation"}
              </Button>
            </form>

            {/* Queued Scenario Changes */}
            {changes.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#1E2421]">
                  Staged Scenario Changes ({changes.length})
                </div>
                {changes.map((c, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-2 rounded-md border border-[#E6E2D8] bg-white px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <Badge tone="neutral">
                        {c.change_type.replace(/_/g, " ")}
                      </Badge>
                      <span className="ml-2 text-[#1E2421]">
                        {c.employee_id ? empMap.get(c.employee_id)?.full_name : ""}
                        {c.brand_id ? ` · ${brandMap.get(c.brand_id)?.name}` : ""}
                        {c.start_date ? ` (${c.start_date})` : ""}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const next = changes.filter((_, i) => i !== idx);
                        setChanges(next);
                        if (next.length > 0) {
                          await executeSimulation(next, acceptedReplacements);
                        } else {
                          setSimResult(null);
                        }
                      }}
                      className="text-[#A83232] hover:opacity-80"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Simulation Impact & Backup Recommendations Right Panel */}
        <div className="space-y-5 xl:col-span-7">
          {!simResult ? (
            <Card>
              <CardContent className="py-12 text-center space-y-2">
                <Activity className="mx-auto h-8 w-8 text-[#3F5E51]" />
                <h3 className="text-sm font-semibold text-[#1E2421]">
                  Configure a scenario on the left to inspect coverage impact
                </h3>
                <p className="mx-auto max-w-md text-xs text-[#5C6460]">
                  The simulator clones {formatMonthYear(selectedYear, selectedMonth)}{" "}
                  without modifying the live roster, computes resulting brand/process gaps,
                  and ranks eligible backup employees by skill, pod, and remaining capacity.
                </p>
              </CardContent>
            </Card>
          ) : (
            <>
              {/* Before vs After Summary */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Card className="p-3.5">
                  <div className="text-[11px] text-[#5C6460]">Original Coverage</div>
                  <div className="mt-1 font-mono text-xl font-semibold">
                    {simResult.original_summary.coverage_score}%
                  </div>
                </Card>
                <Card className="p-3.5">
                  <div className="text-[11px] text-[#5C6460]">Simulated Coverage</div>
                  <div
                    className={cn(
                      "mt-1 font-mono text-xl font-semibold",
                      simResult.simulated_summary.coverage_score >=
                        simResult.original_summary.coverage_score
                        ? "text-[#2F4F42]"
                        : "text-[#A83232]"
                    )}
                  >
                    {simResult.simulated_summary.coverage_score}%
                  </div>
                </Card>
                <Card className="p-3.5">
                  <div className="text-[11px] text-[#5C6460]">Hard Conflicts</div>
                  <div className="mt-1 font-mono text-xl font-semibold">
                    {simResult.original_summary.hard_conflict_count}{" "}
                    <ArrowRight className="inline h-3.5 w-3.5" />{" "}
                    <span
                      className={
                        simResult.simulated_summary.hard_conflict_count > 0
                          ? "text-[#A83232]"
                          : "text-[#2F4F42]"
                      }
                    >
                      {simResult.simulated_summary.hard_conflict_count}
                    </span>
                  </div>
                </Card>
                <Card className="p-3.5">
                  <div className="text-[11px] text-[#5C6460]">Affected Scope</div>
                  <div className="mt-1 text-xs font-medium text-[#1E2421]">
                    {simResult.delta.affected_brand_ids.length} brand(s) ·{" "}
                    {simResult.delta.affected_process_ids.length} proc(s) ·{" "}
                    {simResult.delta.affected_dates.length} day(s)
                  </div>
                </Card>
              </div>

              {simResult.can_apply_cleanly ? (
                <Banner
                  tone="sage"
                  title="Simulation Validated"
                  message="All mandatory coverage and capacity constraints pass in the simulated roster. You can safely click Apply Validated Changes."
                />
              ) : (
                <Banner
                  tone="critical"
                  title="Action Required"
                  message={`${simResult.simulated_summary.hard_conflict_count} hard conflict(s) remain. Stage eligible backup recommendations below to restore valid coverage before applying.`}
                />
              )}

              {/* Backup Recommendation Engine */}
              <Card>
                <CardHeader>
                  <CardTitle>
                    Deterministic Backup Recommendations (
                    {simResult.recommendations.length} gap(s))
                  </CardTitle>
                  <Badge tone="sage">
                    {acceptedReplacements.length} backup(s) staged
                  </Badge>
                </CardHeader>
                <CardContent className="space-y-3">
                  {simResult.recommendations.length === 0 ? (
                    <div className="flex items-center gap-2 rounded-md border border-[#C8D9D0] bg-[#EBF1EE] p-3 text-xs text-[#2F4F42]">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      Zero unstaffed gaps remain in the simulated schedule.
                    </div>
                  ) : (
                    simResult.recommendations.map((rec, idx) => (
                      <div
                        key={`${rec.brand_id}-${rec.process_id}-${rec.date}-${idx}`}
                        className="rounded-md border border-[#E6E2D8] bg-[#FAF9F6] p-3.5 space-y-2.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone="critical">
                              {rec.brand_name} · {rec.process_code}
                            </Badge>
                            <span className="font-mono text-[#5C6460]">
                              {formatLongDate(rec.date)}
                            </span>
                          </div>
                          <span className="font-mono text-[#A83232]">
                            {rec.actual_staff}/{rec.required_staff} staff
                          </span>
                        </div>
                        <p className="text-[#1E2421]">{rec.reason}</p>

                        {rec.manual_intervention_required &&
                        rec.candidates.length === 0 ? (
                          <div className="flex items-center gap-2 rounded border border-[#EEC2C2] bg-[#FDF0F0] px-3 py-2 text-[#A83232]">
                            <AlertTriangle className="h-4 w-4 shrink-0" />
                            <span>
                              Manual intervention required — no qualified, available
                              employee has remaining daily capacity.
                            </span>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            {rec.candidates.map((cand) => (
                              <div
                                key={cand.employee_id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#E6E2D8] bg-white px-3 py-2"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="font-semibold text-[#1E2421]">
                                      {cand.full_name}
                                    </span>
                                    <Badge tone={cand.same_pod ? "sage" : "neutral"}>
                                      Score {cand.score}
                                    </Badge>
                                  </div>
                                  <div className="mt-0.5 text-[11px] text-[#5C6460]">
                                    {cand.rationale}
                                  </div>
                                </div>
                                <Button
                                  size="sm"
                                  disabled={busy}
                                  onClick={() =>
                                    handleStageBackup({
                                      date: rec.date,
                                      brand_id: rec.brand_id,
                                      process_id: rec.process_id,
                                      employee_id: cand.employee_id,
                                    })
                                  }
                                >
                                  <UserPlus className="h-3.5 w-3.5" />
                                  Stage Backup
                                </Button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              {/* Original vs Simulated Diff Table */}
              <Card>
                <CardHeader>
                  <CardTitle>
                    Original vs Simulated Schedule Changes ({entryDiffRows.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  {entryDiffRows.length === 0 ? (
                    <p className="p-4 text-xs text-[#5C6460]">
                      No employee day-status or workload changes compared to original.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[#EFECE4] bg-[#FAF9F6] text-[#5C6460]">
                          <tr>
                            <th className="px-4 py-2 font-medium">Employee</th>
                            <th className="px-3 py-2 font-medium">Date</th>
                            <th className="px-3 py-2 font-medium">Original</th>
                            <th className="px-4 py-2 font-medium">Simulated</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFECE4]">
                          {entryDiffRows.map((d) => (
                            <tr key={`${d.employee_id}-${d.date}`}>
                              <td className="px-4 py-2 font-medium">
                                {empMap.get(d.employee_id)?.full_name ?? "Employee"}
                              </td>
                              <td className="px-3 py-2 font-mono">{d.date}</td>
                              <td className="px-3 py-2">
                                <Badge tone="neutral">
                                  {d.before_status} ({d.before_load}u)
                                </Badge>
                              </td>
                              <td className="px-4 py-2">
                                <Badge tone="sage">
                                  {d.after_status} ({d.after_load}u)
                                </Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function SimulatorPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-[#5C6460]">Loading simulator...</div>}>
      <SimulatorInner />
    </Suspense>
  );
}
