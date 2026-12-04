"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Building2,
  Calendar,
  Edit3,
  Plus,
  Power,
  Settings2,
  Trash2,
} from "lucide-react";
import {
  Badge,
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
  Textarea,
} from "@/components/ui/primitives";
import { useWorkspace } from "@/components/WorkspaceProvider";
import type {
  AssignmentRole,
  Brand,
  OperationalProcess,
  ShiftWindow,
  WorkingRuleType,
} from "@/lib/types";
import { DAY_NAMES_SHORT, cn } from "@/lib/utils";

interface BrandFormProcess {
  process_id: string;
  is_active: boolean;
  min_daily_staff: number;
  workload_weight: number | null;
  override_rule_type: WorkingRuleType | "inherit";
  override_days: number[];
  override_holidays: boolean;
}

interface BrandFormAssignment {
  employee_id: string;
  process_id: string;
  assignment_role: AssignmentRole;
  shift_window: ShiftWindow;
}

const RULE_PRESETS: Record<
  WorkingRuleType,
  { label: string; days: number[]; observeHolidays: boolean }
> = {
  "365_days": {
    label: "365 Days (All days incl. Sundays & Holidays)",
    days: [0, 1, 2, 3, 4, 5, 6],
    observeHolidays: false,
  },
  daily_except_holidays: {
    label: "Daily except Public Holidays (Sundays Active)",
    days: [0, 1, 2, 3, 4, 5, 6],
    observeHolidays: true,
  },
  sundays_and_holidays_off: {
    label: "Mon–Sat (Sundays & Public Holidays Off)",
    days: [1, 2, 3, 4, 5, 6],
    observeHolidays: true,
  },
  mon_to_fri: {
    label: "Mon–Fri (Weekends & Holidays Off)",
    days: [1, 2, 3, 4, 5],
    observeHolidays: true,
  },
  custom: {
    label: "Custom Operating Calendar",
    days: [1, 2, 3, 4, 5, 6],
    observeHolidays: true,
  },
};

export default function BrandsAndProcessesPage() {
  const { dataset, refresh, notify } = useWorkspace();
  const [tab, setTab] = useState<"brands" | "processes">("brands");
  const [podFilter, setPodFilter] = useState("");
  const [saving, setSaving] = useState(false);

  // Brand modal
  const [brandModalOpen, setBrandModalOpen] = useState(false);
  const [editingBrand, setEditingBrand] = useState<Brand | null>(null);
  const [brandForm, setBrandForm] = useState({
    code: "",
    name: "",
    pod_id: dataset.pods[0]?.id ?? "",
    holiday_calendar_id: dataset.holiday_calendars[0]?.id ?? "",
    tier: "standard" as Brand["tier"],
    notes: "",
    default_rule_type: "sundays_and_holidays_off" as WorkingRuleType,
    default_operating_days: [1, 2, 3, 4, 5, 6] as number[],
    default_observe_holidays: true,
    min_staff_weekday: 1,
    min_staff_saturday: 1,
    min_staff_sunday: 0,
    processes: [] as BrandFormProcess[],
    assignments: [] as BrandFormAssignment[],
  });

  // Process modal
  const [procModalOpen, setProcModalOpen] = useState(false);
  const [editingProc, setEditingProc] = useState<OperationalProcess | null>(null);
  const [procForm, setProcForm] = useState({
    code: "",
    name: "",
    description: "",
    default_workload_weight: 35,
  });

  const podMap = useMemo(
    () => new Map(dataset.pods.map((p) => [p.id, p])),
    [dataset.pods]
  );
  const procMap = useMemo(
    () => new Map(dataset.processes.map((p) => [p.id, p])),
    [dataset.processes]
  );
  const empMap = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e])),
    [dataset.employees]
  );
  const calMap = useMemo(
    () => new Map(dataset.holiday_calendars.map((c) => [c.id, c])),
    [dataset.holiday_calendars]
  );

  const filteredBrands = useMemo(
    () =>
      dataset.brands.filter((b) => (!podFilter ? true : b.pod_id === podFilter)),
    [dataset.brands, podFilter]
  );

  const openCreateBrand = () => {
    setEditingBrand(null);
    const defaultProc = dataset.processes[0];
    setBrandForm({
      code: "",
      name: "",
      pod_id: dataset.pods[0]?.id ?? "",
      holiday_calendar_id: dataset.holiday_calendars[0]?.id ?? "",
      tier: "standard",
      notes: "",
      default_rule_type: "sundays_and_holidays_off",
      default_operating_days: [1, 2, 3, 4, 5, 6],
      default_observe_holidays: true,
      min_staff_weekday: 1,
      min_staff_saturday: 1,
      min_staff_sunday: 0,
      processes: defaultProc
        ? [
            {
              process_id: defaultProc.id,
              is_active: true,
              min_daily_staff: 1,
              workload_weight: null,
              override_rule_type: "inherit",
              override_days: [0, 1, 2, 3, 4, 5, 6],
              override_holidays: false,
            },
          ]
        : [],
      assignments: [],
    });
    setBrandModalOpen(true);
  };

  const openEditBrand = (brand: Brand) => {
    setEditingBrand(brand);
    const brandDefaultRule = dataset.working_rules.find(
      (r) => r.brand_id === brand.id && r.process_id === null
    );
    const bps = dataset.brand_processes.filter((bp) => bp.brand_id === brand.id);
    const procRules = new Map(
      dataset.working_rules
        .filter((r) => r.brand_id === brand.id && r.process_id !== null)
        .map((r) => [r.process_id!, r])
    );
    const assigns = dataset.employee_assignments.filter(
      (ea) => ea.brand_id === brand.id && ea.is_active
    );

    setBrandForm({
      code: brand.code,
      name: brand.name,
      pod_id: brand.pod_id,
      holiday_calendar_id: brand.holiday_calendar_id ?? "",
      tier: brand.tier,
      notes: brand.notes,
      default_rule_type: brandDefaultRule?.rule_type ?? "sundays_and_holidays_off",
      default_operating_days:
        brandDefaultRule?.operating_days ?? [1, 2, 3, 4, 5, 6],
      default_observe_holidays: brandDefaultRule?.observe_public_holidays ?? true,
      min_staff_weekday: brandDefaultRule?.min_staff_weekday ?? 1,
      min_staff_saturday: brandDefaultRule?.min_staff_saturday ?? 1,
      min_staff_sunday: brandDefaultRule?.min_staff_sunday ?? 0,
      processes: bps.map((bp) => {
        const pr = procRules.get(bp.process_id);
        return {
          process_id: bp.process_id,
          is_active: bp.is_active,
          min_daily_staff: bp.min_daily_staff,
          workload_weight: bp.workload_weight,
          override_rule_type: pr ? pr.rule_type : "inherit",
          override_days: pr?.operating_days ?? [0, 1, 2, 3, 4, 5, 6],
          override_holidays: pr?.observe_public_holidays ?? false,
        };
      }),
      assignments: assigns.map((a) => ({
        employee_id: a.employee_id,
        process_id: a.process_id,
        assignment_role: a.assignment_role,
        shift_window: a.shift_window,
      })),
    });
    setBrandModalOpen(true);
  };

  const handleSaveBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const workingRulesPayload = [
        {
          process_id: null,
          rule_type: brandForm.default_rule_type,
          operating_days: brandForm.default_operating_days,
          observe_public_holidays: brandForm.default_observe_holidays,
          min_staff_weekday: Number(brandForm.min_staff_weekday),
          min_staff_saturday: Number(brandForm.min_staff_saturday),
          min_staff_sunday: brandForm.default_operating_days.includes(0)
            ? Number(brandForm.min_staff_sunday)
            : 0,
          day_specific_min_staff: {},
          shift_window: "full_day" as const,
        },
        ...brandForm.processes
          .filter((p) => p.override_rule_type !== "inherit")
          .map((p) => ({
            process_id: p.process_id,
            rule_type: p.override_rule_type as WorkingRuleType,
            operating_days: p.override_days,
            observe_public_holidays: p.override_holidays,
            min_staff_weekday: p.min_daily_staff,
            min_staff_saturday: p.min_daily_staff,
            min_staff_sunday: p.override_days.includes(0) ? p.min_daily_staff : 0,
            day_specific_min_staff: {},
            shift_window: "full_day" as const,
          })),
      ];

      const payload = {
        ...(editingBrand ? { id: editingBrand.id } : {}),
        code: brandForm.code,
        name: brandForm.name,
        pod_id: brandForm.pod_id,
        holiday_calendar_id: brandForm.holiday_calendar_id || null,
        tier: brandForm.tier,
        notes: brandForm.notes,
        brand_processes: brandForm.processes.map((p) => ({
          process_id: p.process_id,
          is_active: p.is_active,
          min_daily_staff: Number(p.min_daily_staff),
          workload_weight: p.workload_weight,
        })),
        working_rules: workingRulesPayload,
        assignments: brandForm.assignments,
      };

      const res = await fetch("/api/brands", {
        method: editingBrand ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      await refresh();
      setBrandModalOpen(false);
      notify(
        "sage",
        editingBrand
          ? "Brand operating rules and assignments updated."
          : "Brand created with working calendar."
      );
    } catch (err) {
      notify("critical", err instanceof Error ? err.message : "Failed to save brand");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBrandActive = async (brand: Brand) => {
    try {
      const res = await fetch("/api/brands", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: brand.id, is_active: !brand.is_active }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      await refresh();
      notify(
        "sage",
        `${brand.name} ${brand.is_active ? "deactivated" : "activated"}.`
      );
    } catch (err) {
      notify("critical", err instanceof Error ? err.message : "Update failed");
    }
  };

  const handleSaveProcess = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/processes", {
        method: editingProc ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingProc ? { id: editingProc.id } : {}),
          ...procForm,
          default_workload_weight: Number(procForm.default_workload_weight),
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      await refresh();
      setProcModalOpen(false);
      notify("sage", editingProc ? "Process updated." : "Process created.");
    } catch (err) {
      notify("critical", err instanceof Error ? err.message : "Failed to save process");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleProcActive = async (proc: OperationalProcess) => {
    try {
      const res = await fetch("/api/processes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: proc.id, is_active: !proc.is_active }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      await refresh();
      notify(
        "sage",
        `${proc.name} ${proc.is_active ? "deactivated" : "activated"}.`
      );
    } catch (err) {
      notify("critical", err instanceof Error ? err.message : "Update failed");
    }
  };

  const toggleBrandProcess = (processId: string) => {
    setBrandForm((prev) => {
      const exists = prev.processes.find((p) => p.process_id === processId);
      if (exists) {
        return {
          ...prev,
          processes: prev.processes.filter((p) => p.process_id !== processId),
          assignments: prev.assignments.filter((a) => a.process_id !== processId),
        };
      }
      return {
        ...prev,
        processes: [
          ...prev.processes,
          {
            process_id: processId,
            is_active: true,
            min_daily_staff: 1,
            workload_weight: null,
            override_rule_type: "inherit",
            override_days: [0, 1, 2, 3, 4, 5, 6],
            override_holidays: false,
          },
        ],
      };
    });
  };

  const addAssignmentRow = () => {
    const activeEmps = dataset.employees.filter(
      (e) => e.employment_status === "active"
    );
    const firstProc = brandForm.processes[0]?.process_id ?? dataset.processes[0]?.id;
    if (!activeEmps[0] || !firstProc) return;
    setBrandForm((prev) => ({
      ...prev,
      assignments: [
        ...prev.assignments,
        {
          employee_id: activeEmps[0].id,
          process_id: firstProc,
          assignment_role: "primary",
          shift_window: "full_day",
        },
      ],
    }));
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Brands & Operational Processes"
        description="Configure client-specific working calendars, minimum staffing thresholds, process overrides, and specialist assignments."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setEditingProc(null);
                setProcForm({
                  code: "",
                  name: "",
                  description: "",
                  default_workload_weight: 30,
                });
                setProcModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Add Process
            </Button>
            <Button onClick={openCreateBrand}>
              <Plus className="h-4 w-4" />
              Add Brand
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-md border border-[#D5CFC2] bg-white p-0.5">
          <button
            type="button"
            onClick={() => setTab("brands")}
            className={cn(
              "rounded px-3 py-1.5 text-xs font-medium transition-colors",
              tab === "brands"
                ? "bg-[#3F5E51] text-white"
                : "text-[#5C6460] hover:text-[#1E2421]"
            )}
          >
            Client Brands ({dataset.brands.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("processes")}
            className={cn(
              "rounded px-3 py-1.5 text-xs font-medium transition-colors",
              tab === "processes"
                ? "bg-[#3F5E51] text-white"
                : "text-[#5C6460] hover:text-[#1E2421]"
            )}
          >
            Processes ({dataset.processes.length})
          </button>
        </div>

        {tab === "brands" && (
          <Select
            aria-label="Filter brands by pod"
            className="w-52"
            value={podFilter}
            onChange={(e) => setPodFilter(e.target.value)}
          >
            <option value="">All Operational Pods</option>
            {dataset.pods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        )}
      </div>

      {tab === "brands" ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filteredBrands.map((brand) => {
            const pod = podMap.get(brand.pod_id);
            const cal = brand.holiday_calendar_id
              ? calMap.get(brand.holiday_calendar_id)
              : null;
            const defaultRule = dataset.working_rules.find(
              (r) => r.brand_id === brand.id && r.process_id === null
            );
            const bps = dataset.brand_processes.filter(
              (bp) => bp.brand_id === brand.id && bp.is_active
            );
            const assigns = dataset.employee_assignments.filter(
              (ea) => ea.brand_id === brand.id && ea.is_active
            );
            const uniqueEmpIds = Array.from(
              new Set(assigns.map((a) => a.employee_id))
            );
            const procOverrides = dataset.working_rules.filter(
              (r) => r.brand_id === brand.id && r.process_id !== null
            );

            return (
              <Card
                key={brand.id}
                className={cn(!brand.is_active && "opacity-65")}
              >
                <CardHeader>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Building2 className="h-4 w-4 text-[#3F5E51]" />
                      <CardTitle>{brand.name}</CardTitle>
                      <Badge
                        tone={uniqueEmpIds.length === 1 ? "warn" : "sage"}
                      >
                        {uniqueEmpIds.length === 1
                          ? "Single-Employee Brand"
                          : `${uniqueEmpIds.length} Specialists`}
                      </Badge>
                      {!brand.is_active && <Badge tone="neutral">Inactive</Badge>}
                    </div>
                    <p className="mt-1 text-xs text-[#5C6460]">
                      {pod?.name} · Calendar: {cal?.name ?? "Company Default"}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openEditBrand(brand)}
                    >
                      <Settings2 className="h-3.5 w-3.5" />
                      Configure
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleToggleBrandActive(brand)}
                      title={brand.is_active ? "Deactivate brand" : "Activate brand"}
                    >
                      <Power className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="rounded-md border border-[#EFECE4] bg-[#FAF9F6] p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-[#1E2421]">
                        Base Schedule:{" "}
                        {defaultRule
                          ? RULE_PRESETS[defaultRule.rule_type]?.label ??
                            defaultRule.rule_type
                          : "365 Days"}
                      </span>
                      <span className="font-mono text-[11px] text-[#5C6460]">
                        {defaultRule?.operating_days
                          .map((d) => DAY_NAMES_SHORT[d])
                          .join(", ")}
                      </span>
                    </div>
                    {procOverrides.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {procOverrides.map((pr) => (
                          <Badge key={pr.id} tone="info">
                            {procMap.get(pr.process_id!)?.code} Override:{" "}
                            {pr.rule_type.replace(/_/g, " ")}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="mb-1.5 font-medium text-[#4A524E]">
                      Active Processes &amp; Minimum Staffing
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {bps.map((bp) => {
                        const proc = procMap.get(bp.process_id);
                        return (
                          <Badge key={bp.id} tone="neutral">
                            {proc?.code}: min {bp.min_daily_staff}/day
                          </Badge>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 font-medium text-[#4A524E]">
                      Assigned Resources ({assigns.length} allocations)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {assigns.map((a) => {
                        const emp = empMap.get(a.employee_id);
                        const proc = procMap.get(a.process_id);
                        return (
                          <Badge
                            key={a.id}
                            tone={a.assignment_role === "backup" ? "olive" : "sage"}
                          >
                            {emp?.full_name} → {proc?.code} ({a.assignment_role})
                          </Badge>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-1">
                    <Link
                      href={`/roster?brandId=${brand.id}`}
                      className="inline-flex items-center gap-1.5 font-medium text-[#3F5E51] hover:underline"
                    >
                      <Calendar className="h-3.5 w-3.5" />
                      Open Brand-Wise Roster
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#EFECE4] bg-[#FAF9F6] text-[#5C6460]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Code</th>
                    <th className="px-3 py-3 font-medium">Process Name</th>
                    <th className="px-3 py-3 font-medium">Description</th>
                    <th className="px-3 py-3 font-medium">Default Workload</th>
                    <th className="px-3 py-3 font-medium">Brands Using</th>
                    <th className="px-3 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE4]">
                  {dataset.processes.map((proc) => {
                    const usageCount = dataset.brand_processes.filter(
                      (bp) => bp.process_id === proc.id && bp.is_active
                    ).length;
                    return (
                      <tr key={proc.id} className="hover:bg-[#FAF9F6]">
                        <td className="px-4 py-3 font-mono font-semibold text-[#3F5E51]">
                          {proc.code}
                        </td>
                        <td className="px-3 py-3 font-medium text-[#1E2421]">
                          {proc.name}
                        </td>
                        <td className="px-3 py-3 text-[#5C6460]">
                          {proc.description}
                        </td>
                        <td className="px-3 py-3 font-mono">
                          {proc.default_workload_weight} units
                        </td>
                        <td className="px-3 py-3 font-mono">{usageCount} brands</td>
                        <td className="px-3 py-3">
                          <Badge tone={proc.is_active ? "sage" : "neutral"}>
                            {proc.is_active ? "Active" : "Inactive"}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setEditingProc(proc);
                                setProcForm({
                                  code: proc.code,
                                  name: proc.name,
                                  description: proc.description,
                                  default_workload_weight:
                                    proc.default_workload_weight,
                                });
                                setProcModalOpen(true);
                              }}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleToggleProcActive(proc)}
                              title="Toggle active status"
                            >
                              <Power className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Brand Config Modal */}
      <Modal
        open={brandModalOpen}
        onClose={() => setBrandModalOpen(false)}
        title={editingBrand ? `Configure ${editingBrand.name}` : "Add Client Brand"}
        subtitle="Set operating calendar, process-specific overrides, minimum staffing, and specialist assignments."
        wide
      >
        <form onSubmit={handleSaveBrand} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel>Brand Code</FieldLabel>
              <Input
                required
                placeholder="VELORA"
                value={brandForm.code}
                onChange={(e) =>
                  setBrandForm({ ...brandForm, code: e.target.value })
                }
              />
            </div>
            <div>
              <FieldLabel>Brand Name</FieldLabel>
              <Input
                required
                placeholder="Velora Botanics"
                value={brandForm.name}
                onChange={(e) =>
                  setBrandForm({ ...brandForm, name: e.target.value })
                }
              />
            </div>
            <div>
              <FieldLabel>Assigned Pod</FieldLabel>
              <Select
                value={brandForm.pod_id}
                onChange={(e) =>
                  setBrandForm({ ...brandForm, pod_id: e.target.value })
                }
              >
                {dataset.pods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel>Holiday Calendar</FieldLabel>
              <Select
                value={brandForm.holiday_calendar_id}
                onChange={(e) =>
                  setBrandForm({
                    ...brandForm,
                    holiday_calendar_id: e.target.value,
                  })
                }
              >
                <option value="">Company Global Holidays Only</option>
                {dataset.holiday_calendars.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.region})
                  </option>
                ))}
              </Select>
            </div>
            <div className="sm:col-span-2">
              <FieldLabel>Default Operating Schedule Preset</FieldLabel>
              <Select
                value={brandForm.default_rule_type}
                onChange={(e) => {
                  const rt = e.target.value as WorkingRuleType;
                  const preset = RULE_PRESETS[rt];
                  setBrandForm({
                    ...brandForm,
                    default_rule_type: rt,
                    default_operating_days: preset.days,
                    default_observe_holidays: preset.observeHolidays,
                    min_staff_sunday: preset.days.includes(0) ? 1 : 0,
                  });
                }}
              >
                {Object.entries(RULE_PRESETS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {/* Operating weekdays + holiday toggle */}
          <div className="rounded-md border border-[#E6E2D8] bg-[#FAF9F6] p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#1E2421]">
                Operating Days
              </span>
              <label className="flex items-center gap-2 text-xs text-[#454D49] cursor-pointer">
                <input
                  type="checkbox"
                  checked={brandForm.default_observe_holidays}
                  onChange={(e) =>
                    setBrandForm({
                      ...brandForm,
                      default_observe_holidays: e.target.checked,
                    })
                  }
                />
                Closed on Public Holidays
              </label>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DAY_NAMES_SHORT.map((name, idx) => {
                const active = brandForm.default_operating_days.includes(idx);
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => {
                      const next = active
                        ? brandForm.default_operating_days.filter((d) => d !== idx)
                        : [...brandForm.default_operating_days, idx].sort();
                      setBrandForm({
                        ...brandForm,
                        default_rule_type: "custom",
                        default_operating_days: next.length > 0 ? next : [1],
                      });
                    }}
                    className={cn(
                      "rounded border px-2.5 py-1 text-xs font-medium",
                      active
                        ? "border-[#3F5E51] bg-[#3F5E51] text-white"
                        : "border-[#D5CFC2] bg-white text-[#5C6460]"
                    )}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Processes & Process-level rule overrides */}
          <div>
            <FieldLabel>Active Processes &amp; Minimum Staffing</FieldLabel>
            <div className="space-y-2">
              {dataset.processes.map((proc) => {
                const sel = brandForm.processes.find(
                  (p) => p.process_id === proc.id
                );
                return (
                  <div
                    key={proc.id}
                    className="rounded-md border border-[#E6E2D8] bg-[#FAF9F6] p-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2 font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(sel)}
                          onChange={() => toggleBrandProcess(proc.id)}
                        />
                        <span>
                          {proc.code} — {proc.name}
                        </span>
                      </label>
                      {sel && (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[#5C6460]">Min staff:</span>
                          <input
                            type="number"
                            min={1}
                            max={10}
                            className="h-7 w-14 rounded border border-[#D5CFC2] bg-white px-2 text-xs"
                            value={sel.min_daily_staff}
                            onChange={(e) =>
                              setBrandForm((prev) => ({
                                ...prev,
                                processes: prev.processes.map((p) =>
                                  p.process_id === proc.id
                                    ? {
                                        ...p,
                                        min_daily_staff: Number(e.target.value),
                                      }
                                    : p
                                ),
                              }))
                            }
                          />
                          <select
                            className="h-7 rounded border border-[#D5CFC2] bg-white px-2 text-xs"
                            value={sel.override_rule_type}
                            onChange={(e) => {
                              const rt = e.target.value as
                                | WorkingRuleType
                                | "inherit";
                              setBrandForm((prev) => ({
                                ...prev,
                                processes: prev.processes.map((p) =>
                                  p.process_id === proc.id
                                    ? {
                                        ...p,
                                        override_rule_type: rt,
                                        override_days:
                                          rt === "inherit"
                                            ? p.override_days
                                            : RULE_PRESETS[rt].days,
                                        override_holidays:
                                          rt === "inherit"
                                            ? p.override_holidays
                                            : RULE_PRESETS[rt].observeHolidays,
                                      }
                                    : p
                                ),
                              }));
                            }}
                          >
                            <option value="inherit">Inherit Brand Schedule</option>
                            <option value="365_days">Override: 365 Days</option>
                            <option value="daily_except_holidays">
                              Override: Daily except Holidays
                            </option>
                            <option value="sundays_and_holidays_off">
                              Override: Sundays &amp; Holidays Off
                            </option>
                          </select>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Employee Assignments */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <FieldLabel>Assigned Employees</FieldLabel>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addAssignmentRow}
              >
                <Plus className="h-3.5 w-3.5" />
                Assign Employee
              </Button>
            </div>
            <div className="space-y-2">
              {brandForm.assignments.map((asgn, idx) => (
                <div
                  key={`${asgn.employee_id}-${asgn.process_id}-${idx}`}
                  className="grid grid-cols-1 gap-2 rounded-md border border-[#E6E2D8] bg-[#FAF9F6] p-2 sm:grid-cols-12"
                >
                  <div className="sm:col-span-5">
                    <Select
                      value={asgn.employee_id}
                      onChange={(e) =>
                        setBrandForm((prev) => ({
                          ...prev,
                          assignments: prev.assignments.map((a, i) =>
                            i === idx ? { ...a, employee_id: e.target.value } : a
                          ),
                        }))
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
                  <div className="sm:col-span-3">
                    <Select
                      value={asgn.process_id}
                      onChange={(e) =>
                        setBrandForm((prev) => ({
                          ...prev,
                          assignments: prev.assignments.map((a, i) =>
                            i === idx ? { ...a, process_id: e.target.value } : a
                          ),
                        }))
                      }
                    >
                      {brandForm.processes.map((bp) => {
                        const proc = procMap.get(bp.process_id);
                        return (
                          <option key={bp.process_id} value={bp.process_id}>
                            {proc?.code}
                          </option>
                        );
                      })}
                    </Select>
                  </div>
                  <div className="sm:col-span-3">
                    <Select
                      value={asgn.assignment_role}
                      onChange={(e) =>
                        setBrandForm((prev) => ({
                          ...prev,
                          assignments: prev.assignments.map((a, i) =>
                            i === idx
                              ? {
                                  ...a,
                                  assignment_role: e.target
                                    .value as AssignmentRole,
                                }
                              : a
                          ),
                        }))
                      }
                    >
                      <option value="dedicated">Dedicated</option>
                      <option value="primary">Primary</option>
                      <option value="shared">Shared</option>
                      <option value="backup">Backup</option>
                    </Select>
                  </div>
                  <div className="sm:col-span-1 flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        setBrandForm((prev) => ({
                          ...prev,
                          assignments: prev.assignments.filter((_, i) => i !== idx),
                        }))
                      }
                      className="rounded p-1.5 text-[#A83232] hover:bg-[#FDF0F0]"
                      title="Remove assignment"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setBrandModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : editingBrand ? "Save Brand Config" : "Create Brand"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Process Modal */}
      <Modal
        open={procModalOpen}
        onClose={() => setProcModalOpen(false)}
        title={editingProc ? `Edit ${editingProc.name}` : "Add Operational Process"}
      >
        <form onSubmit={handleSaveProcess} className="space-y-3">
          <div>
            <FieldLabel>Process Code</FieldLabel>
            <Input
              required
              placeholder="QA"
              value={procForm.code}
              onChange={(e) => setProcForm({ ...procForm, code: e.target.value })}
            />
          </div>
          <div>
            <FieldLabel>Process Name</FieldLabel>
            <Input
              required
              placeholder="Quality Assurance"
              value={procForm.name}
              onChange={(e) => setProcForm({ ...procForm, name: e.target.value })}
            />
          </div>
          <div>
            <FieldLabel>Default Daily Workload Units</FieldLabel>
            <Input
              type="number"
              min={5}
              max={150}
              value={procForm.default_workload_weight}
              onChange={(e) =>
                setProcForm({
                  ...procForm,
                  default_workload_weight: Number(e.target.value),
                })
              }
            />
          </div>
          <div>
            <FieldLabel>Description</FieldLabel>
            <Textarea
              rows={2}
              value={procForm.description}
              onChange={(e) =>
                setProcForm({ ...procForm, description: e.target.value })
              }
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setProcModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Process"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
