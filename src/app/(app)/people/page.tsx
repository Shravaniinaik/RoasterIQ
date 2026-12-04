"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpDown,
  Building2,
  Calendar,
  Edit3,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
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
import type { Employee, Pod, ProficiencyLevel } from "@/lib/types";
import { DAY_NAMES_FULL, cn } from "@/lib/utils";

const PAGE_SIZE = 12;

export default function PeopleAndPodsPage() {
  const { dataset, refresh, notify, selectedYear, selectedMonth } = useWorkspace();
  const [tab, setTab] = useState<"employees" | "pods">("employees");
  const [search, setSearch] = useState("");
  const [podFilter, setPodFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("active");
  const [sortBy, setSortBy] = useState<"code" | "name" | "workload">("code");
  const [page, setPage] = useState(1);

  // Employee modal state
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [empForm, setEmpForm] = useState({
    employee_code: "",
    full_name: "",
    email: "",
    pod_id: dataset.pods[0]?.id ?? "",
    role: "agent" as Employee["role"],
    employment_status: "active" as Employee["employment_status"],
    preferred_weekly_off_day: "0",
    max_daily_workload: 100,
    max_concurrent_processes: 3,
    notes: "",
    skills: [] as Array<{ process_id: string; proficiency_level: ProficiencyLevel }>,
  });
  const [saving, setSaving] = useState(false);

  // Employee detail profile modal
  const [profileEmp, setProfileEmp] = useState<Employee | null>(null);

  // Pod modal state
  const [podModalOpen, setPodModalOpen] = useState(false);
  const [editingPod, setEditingPod] = useState<Pod | null>(null);
  const [podForm, setPodForm] = useState({
    code: "",
    name: "",
    description: "",
    lead_employee_id: "",
  });

  const podMap = useMemo(
    () => new Map(dataset.pods.map((p) => [p.id, p])),
    [dataset.pods]
  );
  const empMap = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e])),
    [dataset.employees]
  );
  const procMap = useMemo(
    () => new Map(dataset.processes.map((p) => [p.id, p])),
    [dataset.processes]
  );
  const brandMap = useMemo(
    () => new Map(dataset.brands.map((b) => [b.id, b])),
    [dataset.brands]
  );

  const activePeriod = useMemo(
    () =>
      dataset.roster_periods.find(
        (p) => p.year === selectedYear && p.month === selectedMonth
      ) ?? dataset.roster_periods[0],
    [dataset.roster_periods, selectedYear, selectedMonth]
  );

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return dataset.employees
      .filter((e) => {
        if (statusFilter !== "all" && e.employment_status !== statusFilter) return false;
        if (podFilter && e.pod_id !== podFilter) return false;
        if (q) {
          const match =
            e.full_name.toLowerCase().includes(q) ||
            e.employee_code.toLowerCase().includes(q) ||
            (e.email ?? "").toLowerCase().includes(q);
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "name") return a.full_name.localeCompare(b.full_name);
        if (sortBy === "workload") return b.max_daily_workload - a.max_daily_workload;
        return a.employee_code.localeCompare(b.employee_code);
      });
  }, [dataset.employees, statusFilter, podFilter, search, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredEmployees.length / PAGE_SIZE));
  const pagedEmployees = filteredEmployees.slice(
    (page - 1) * PAGE_SIZE,
    page * PAGE_SIZE
  );

  const openCreateEmployee = () => {
    const nextNum = dataset.employees.length + 1;
    setEditingEmp(null);
    setEmpForm({
      employee_code: `EMP-${String(nextNum).padStart(3, "0")}`,
      full_name: "",
      email: "",
      pod_id: dataset.pods[0]?.id ?? "",
      role: "agent",
      employment_status: "active",
      preferred_weekly_off_day: "0",
      max_daily_workload: 100,
      max_concurrent_processes: 3,
      notes: "",
      skills: dataset.processes[0]
        ? [{ process_id: dataset.processes[0].id, proficiency_level: "primary" }]
        : [],
    });
    setEmpModalOpen(true);
  };

  const openEditEmployee = (emp: Employee) => {
    const skills = dataset.employee_skills
      .filter((s) => s.employee_id === emp.id)
      .map((s) => ({
        process_id: s.process_id,
        proficiency_level: s.proficiency_level,
      }));
    setEditingEmp(emp);
    setEmpForm({
      employee_code: emp.employee_code,
      full_name: emp.full_name,
      email: emp.email ?? "",
      pod_id: emp.pod_id,
      role: emp.role,
      employment_status: emp.employment_status,
      preferred_weekly_off_day:
        emp.preferred_weekly_off_day === null
          ? "none"
          : String(emp.preferred_weekly_off_day),
      max_daily_workload: emp.max_daily_workload,
      max_concurrent_processes: emp.max_concurrent_processes,
      notes: emp.notes,
      skills,
    });
    setEmpModalOpen(true);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...(editingEmp ? { id: editingEmp.id } : {}),
        employee_code: empForm.employee_code,
        full_name: empForm.full_name,
        email: empForm.email.trim() ? empForm.email.trim() : null,
        pod_id: empForm.pod_id,
        role: empForm.role,
        employment_status: empForm.employment_status,
        preferred_weekly_off_day:
          empForm.preferred_weekly_off_day === "none"
            ? null
            : Number(empForm.preferred_weekly_off_day),
        max_daily_workload: Number(empForm.max_daily_workload),
        max_concurrent_processes: Number(empForm.max_concurrent_processes),
        notes: empForm.notes,
        skills: empForm.skills,
      };
      const res = await fetch("/api/employees", {
        method: editingEmp ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      await refresh();
      setEmpModalOpen(false);
      notify("sage", editingEmp ? "Employee updated." : "Employee added to roster pool.");
    } catch (err) {
      notify("critical", err instanceof Error ? err.message : "Failed to save employee");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (emp: Employee) => {
    const nextStatus = emp.employment_status === "active" ? "inactive" : "active";
    try {
      const res = await fetch("/api/employees", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: emp.id, employment_status: nextStatus }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      await refresh();
      notify(
        "sage",
        `${emp.full_name} marked ${nextStatus}. Historical roster records preserved.`
      );
    } catch (err) {
      notify("critical", err instanceof Error ? err.message : "Status update failed");
    }
  };

  const handleAttemptDelete = async (emp: Employee) => {
    try {
      const res = await fetch(`/api/employees?id=${emp.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!json.ok) {
        notify("warn", json.error);
        return;
      }
      await refresh();
      notify("sage", `${emp.full_name} removed.`);
    } catch (err) {
      notify("critical", err instanceof Error ? err.message : "Delete failed");
    }
  };

  const openCreatePod = () => {
    setEditingPod(null);
    setPodForm({ code: "", name: "", description: "", lead_employee_id: "" });
    setPodModalOpen(true);
  };

  const openEditPod = (pod: Pod) => {
    setEditingPod(pod);
    setPodForm({
      code: pod.code,
      name: pod.name,
      description: pod.description,
      lead_employee_id: pod.lead_employee_id ?? "",
    });
    setPodModalOpen(true);
  };

  const handleSavePod = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/pods", {
        method: editingPod ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingPod ? { id: editingPod.id } : {}),
          code: podForm.code,
          name: podForm.name,
          description: podForm.description,
          lead_employee_id: podForm.lead_employee_id || null,
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      await refresh();
      setPodModalOpen(false);
      notify("sage", editingPod ? "Pod updated." : "Operational pod created.");
    } catch (err) {
      notify("critical", err instanceof Error ? err.message : "Failed to save pod");
    } finally {
      setSaving(false);
    }
  };

  const toggleSkill = (processId: string) => {
    setEmpForm((prev) => {
      const exists = prev.skills.find((s) => s.process_id === processId);
      if (exists) {
        return {
          ...prev,
          skills: prev.skills.filter((s) => s.process_id !== processId),
        };
      }
      return {
        ...prev,
        skills: [...prev.skills, { process_id: processId, proficiency_level: "primary" }],
      };
    });
  };

  const setSkillLevel = (processId: string, lvl: ProficiencyLevel) => {
    setEmpForm((prev) => ({
      ...prev,
      skills: prev.skills.map((s) =>
        s.process_id === processId ? { ...s, proficiency_level: lvl } : s
      ),
    }));
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="People & Operational Pods"
        description="Manage employee capabilities, workload capacities, weekly-off preferences, and pod leadership."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={openCreatePod}>
              <Plus className="h-4 w-4" />
              New Pod
            </Button>
            <Button onClick={openCreateEmployee}>
              <Plus className="h-4 w-4" />
              Add Employee
            </Button>
          </div>
        }
      />

      {/* View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-md border border-[#D5CFC2] bg-white p-0.5">
          <button
            type="button"
            onClick={() => setTab("employees")}
            className={cn(
              "rounded px-3 py-1.5 text-xs font-medium transition-colors",
              tab === "employees"
                ? "bg-[#3F5E51] text-white"
                : "text-[#5C6460] hover:text-[#1E2421]"
            )}
          >
            Employees ({dataset.employees.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("pods")}
            className={cn(
              "rounded px-3 py-1.5 text-xs font-medium transition-colors",
              tab === "pods"
                ? "bg-[#3F5E51] text-white"
                : "text-[#5C6460] hover:text-[#1E2421]"
            )}
          >
            Operational Pods ({dataset.pods.length})
          </button>
        </div>

        {tab === "employees" && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-52">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[#7B827E]" />
              <Input
                placeholder="Search name or code..."
                className="pl-8"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <Select
              aria-label="Filter by pod"
              className="w-44"
              value={podFilter}
              onChange={(e) => {
                setPodFilter(e.target.value);
                setPage(1);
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
              aria-label="Filter by status"
              className="w-32"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as "all" | "active" | "inactive");
                setPage(1);
              }}
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="all">All Status</option>
            </Select>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setSortBy((s) =>
                  s === "code" ? "name" : s === "name" ? "workload" : "code"
                )
              }
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              Sort: {sortBy}
            </Button>
          </div>
        )}
      </div>

      {tab === "employees" ? (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#EFECE4] bg-[#FAF9F6] text-[#5C6460]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Employee</th>
                    <th className="px-3 py-3 font-medium">Pod &amp; Role</th>
                    <th className="px-3 py-3 font-medium">Skills</th>
                    <th className="px-3 py-3 font-medium">Assigned Brands</th>
                    <th className="px-3 py-3 font-medium">Pref Off / Cap</th>
                    <th className="px-3 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE4]">
                  {pagedEmployees.map((emp) => {
                    const skills = dataset.employee_skills.filter(
                      (s) => s.employee_id === emp.id
                    );
                    const assigns = dataset.employee_assignments.filter(
                      (a) => a.employee_id === emp.id && a.is_active
                    );
                    const brandNames = Array.from(
                      new Set(assigns.map((a) => brandMap.get(a.brand_id)?.name ?? ""))
                    ).filter(Boolean);

                    return (
                      <tr key={emp.id} className="hover:bg-[#FAF9F6]">
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => setProfileEmp(emp)}
                            className="text-left hover:underline"
                          >
                            <div className="font-semibold text-[#1E2421]">
                              {emp.full_name}
                            </div>
                            <div className="font-mono text-[11px] text-[#5C6460]">
                              {emp.employee_code}
                            </div>
                          </button>
                        </td>
                        <td className="px-3 py-3">
                          <div className="text-[#1E2421]">
                            {podMap.get(emp.pod_id)?.code}
                          </div>
                          <div className="text-[11px] capitalize text-[#5C6460]">
                            {emp.role.replace("_", " ")}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap gap-1">
                            {skills.map((s) => (
                              <Badge
                                key={s.id}
                                tone={
                                  s.proficiency_level === "primary"
                                    ? "sage"
                                    : "neutral"
                                }
                              >
                                {procMap.get(s.process_id)?.code}
                              </Badge>
                            ))}
                          </div>
                        </td>
                        <td className="px-3 py-3 max-w-[200px]">
                          {brandNames.length > 0 ? (
                            <span className="text-[#1E2421]">
                              {brandNames.join(", ")}
                            </span>
                          ) : (
                            <span className="text-[#7B827E]">Standby / Backup Pool</span>
                          )}
                        </td>
                        <td className="px-3 py-3 font-mono text-[11px] text-[#454D49]">
                          <div>
                            {emp.preferred_weekly_off_day === null
                              ? "Flexible"
                              : DAY_NAMES_FULL[emp.preferred_weekly_off_day]?.slice(0, 3)}
                          </div>
                          <div>
                            {emp.max_daily_workload}u · {emp.max_concurrent_processes}p
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <Badge
                            tone={emp.employment_status === "active" ? "sage" : "neutral"}
                          >
                            {emp.employment_status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => openEditEmployee(emp)}
                              title="Edit employee"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleToggleStatus(emp)}
                              title={
                                emp.employment_status === "active"
                                  ? "Deactivate employee"
                                  : "Reactivate employee"
                              }
                            >
                              {emp.employment_status === "active" ? (
                                <UserMinus className="h-3.5 w-3.5 text-[#9A5B13]" />
                              ) : (
                                <UserCheck className="h-3.5 w-3.5 text-[#3F5E51]" />
                              )}
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleAttemptDelete(emp)}
                              title="Delete employee (blocked if historical roster exists)"
                            >
                              <Trash2 className="h-3.5 w-3.5 text-[#A83232]" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-[#EFECE4] px-4 py-3 text-xs text-[#5C6460]">
              <span>
                Showing {pagedEmployees.length} of {filteredEmployees.length} employees
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </Button>
                <span className="font-mono">
                  {page} / {totalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {dataset.pods.map((pod) => {
            const lead = pod.lead_employee_id
              ? empMap.get(pod.lead_employee_id)
              : null;
            const members = dataset.employees.filter(
              (e) => e.pod_id === pod.id && e.employment_status === "active"
            );
            const podBrands = dataset.brands.filter(
              (b) => b.pod_id === pod.id && b.is_active
            );
            return (
              <Card key={pod.id}>
                <CardHeader>
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge tone="sage">{pod.code}</Badge>
                      <CardTitle>{pod.name}</CardTitle>
                    </div>
                    <p className="mt-1 text-xs text-[#5C6460]">{pod.description}</p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => openEditPod(pod)}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-[#FAF9F6] px-3 py-2 border border-[#EFECE4]">
                    <span className="text-[#5C6460]">Pod Lead</span>
                    <span className="font-semibold text-[#1E2421]">
                      {lead ? `${lead.full_name} (${lead.employee_code})` : "Unassigned"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[#5C6460]">
                      <Users className="h-3.5 w-3.5" />
                      {members.length} active employees
                    </span>
                    <span className="flex items-center gap-1.5 text-[#5C6460]">
                      <Building2 className="h-3.5 w-3.5" />
                      {podBrands.length} brands
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {podBrands.map((b) => (
                      <Badge key={b.id} tone="neutral">
                        {b.name}
                      </Badge>
                    ))}
                  </div>
                  <div className="pt-1">
                    <Link
                      href={`/roster?podId=${pod.id}`}
                      className="inline-flex items-center gap-1.5 font-medium text-[#3F5E51] hover:underline"
                    >
                      <Calendar className="h-3.5 w-3.5" />
                      View Pod-Wise Monthly Roster
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add/Edit Employee Modal */}
      <Modal
        open={empModalOpen}
        onClose={() => setEmpModalOpen(false)}
        title={editingEmp ? `Edit ${editingEmp.full_name}` : "Add Employee"}
        subtitle="Configure pod membership, process skills, daily workload capacity, and weekly-off preferences."
        wide
      >
        <form onSubmit={handleSaveEmployee} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel>Employee Code</FieldLabel>
              <Input
                required
                value={empForm.employee_code}
                onChange={(e) =>
                  setEmpForm({ ...empForm, employee_code: e.target.value })
                }
              />
            </div>
            <div>
              <FieldLabel>Full Name</FieldLabel>
              <Input
                required
                value={empForm.full_name}
                onChange={(e) =>
                  setEmpForm({ ...empForm, full_name: e.target.value })
                }
              />
            </div>
            <div>
              <FieldLabel>Email (Optional Demo)</FieldLabel>
              <Input
                type="email"
                value={empForm.email}
                onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })}
              />
            </div>
            <div>
              <FieldLabel>Operational Pod</FieldLabel>
              <Select
                value={empForm.pod_id}
                onChange={(e) => setEmpForm({ ...empForm, pod_id: e.target.value })}
              >
                {dataset.pods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel>Role</FieldLabel>
              <Select
                value={empForm.role}
                onChange={(e) =>
                  setEmpForm({ ...empForm, role: e.target.value as Employee["role"] })
                }
              >
                <option value="agent">Agent</option>
                <option value="senior_specialist">Senior Specialist</option>
                <option value="pod_lead">Pod Lead</option>
                <option value="operations_manager">Operations Manager</option>
              </Select>
            </div>
            <div>
              <FieldLabel>Preferred Weekly-Off Day</FieldLabel>
              <Select
                value={empForm.preferred_weekly_off_day}
                onChange={(e) =>
                  setEmpForm({ ...empForm, preferred_weekly_off_day: e.target.value })
                }
              >
                <option value="none">No Preference (Flexible)</option>
                {DAY_NAMES_FULL.map((d, i) => (
                  <option key={d} value={String(i)}>
                    {d}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel>Max Daily Workload Units</FieldLabel>
              <Input
                type="number"
                min={20}
                max={300}
                value={empForm.max_daily_workload}
                onChange={(e) =>
                  setEmpForm({
                    ...empForm,
                    max_daily_workload: Number(e.target.value),
                  })
                }
              />
            </div>
            <div>
              <FieldLabel>Max Concurrent Processes / Day</FieldLabel>
              <Input
                type="number"
                min={1}
                max={8}
                value={empForm.max_concurrent_processes}
                onChange={(e) =>
                  setEmpForm({
                    ...empForm,
                    max_concurrent_processes: Number(e.target.value),
                  })
                }
              />
            </div>
          </div>

          <div>
            <FieldLabel>Process Capabilities &amp; Proficiency</FieldLabel>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {dataset.processes.map((proc) => {
                const selected = empForm.skills.find((s) => s.process_id === proc.id);
                return (
                  <div
                    key={proc.id}
                    className={cn(
                      "flex items-center justify-between rounded-md border px-3 py-2 text-xs",
                      selected
                        ? "border-[#3F5E51] bg-[#EBF1EE]"
                        : "border-[#E6E2D8] bg-[#FAF9F6]"
                    )}
                  >
                    <label className="flex items-center gap-2 font-medium cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(selected)}
                        onChange={() => toggleSkill(proc.id)}
                      />
                      <span>
                        {proc.code} — {proc.name}
                      </span>
                    </label>
                    {selected && (
                      <select
                        className="rounded border border-[#C8D9D0] bg-white px-1.5 py-0.5 text-[11px]"
                        value={selected.proficiency_level}
                        onChange={(e) =>
                          setSkillLevel(proc.id, e.target.value as ProficiencyLevel)
                        }
                      >
                        <option value="primary">Primary</option>
                        <option value="backup">Backup</option>
                        <option value="trainee">Trainee</option>
                      </select>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <FieldLabel>Operational Notes</FieldLabel>
            <Textarea
              rows={2}
              value={empForm.notes}
              onChange={(e) => setEmpForm({ ...empForm, notes: e.target.value })}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setEmpModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : editingEmp ? "Save Changes" : "Create Employee"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Pod Modal */}
      <Modal
        open={podModalOpen}
        onClose={() => setPodModalOpen(false)}
        title={editingPod ? `Edit ${editingPod.name}` : "Create Operational Pod"}
      >
        <form onSubmit={handleSavePod} className="space-y-3">
          <div>
            <FieldLabel>Pod Code</FieldLabel>
            <Input
              required
              placeholder="POD-ZETA"
              value={podForm.code}
              onChange={(e) => setPodForm({ ...podForm, code: e.target.value })}
            />
          </div>
          <div>
            <FieldLabel>Pod Name</FieldLabel>
            <Input
              required
              placeholder="Pod Zeta — Specialty Retail"
              value={podForm.name}
              onChange={(e) => setPodForm({ ...podForm, name: e.target.value })}
            />
          </div>
          <div>
            <FieldLabel>Pod Lead</FieldLabel>
            <Select
              value={podForm.lead_employee_id}
              onChange={(e) =>
                setPodForm({ ...podForm, lead_employee_id: e.target.value })
              }
            >
              <option value="">Unassigned</option>
              {dataset.employees
                .filter((e) => e.employment_status === "active")
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.full_name} ({e.employee_code})
                  </option>
                ))}
            </Select>
          </div>
          <div>
            <FieldLabel>Description</FieldLabel>
            <Textarea
              rows={2}
              value={podForm.description}
              onChange={(e) =>
                setPodForm({ ...podForm, description: e.target.value })
              }
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPodModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Pod"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Employee Profile Modal */}
      <Modal
        open={Boolean(profileEmp)}
        onClose={() => setProfileEmp(null)}
        title={profileEmp ? `${profileEmp.full_name} (${profileEmp.employee_code})` : ""}
        subtitle={
          profileEmp
            ? `${podMap.get(profileEmp.pod_id)?.name ?? ""} · ${profileEmp.role.replace("_", " ")}`
            : undefined
        }
        wide
      >
        {profileEmp &&
          (() => {
            const empEntries = activePeriod
              ? dataset.roster_entries.filter(
                  (e) =>
                    e.roster_period_id === activePeriod.id &&
                    e.employee_id === profileEmp.id
                )
              : [];
            const workingCount = empEntries.filter(
              (e) => e.day_status === "working"
            ).length;
            const offCount = empEntries.filter(
              (e) => e.day_status === "weekly_off"
            ).length;
            const leaveCount = empEntries.filter(
              (e) => e.day_status === "leave" || e.day_status === "comp_off"
            ).length;
            const avgLoad =
              workingCount === 0
                ? 0
                : Math.round(
                    empEntries.reduce((s, e) => s + e.total_workload, 0) /
                      workingCount
                  );

            const empAssigns = dataset.employee_assignments.filter(
              (a) => a.employee_id === profileEmp.id && a.is_active
            );

            return (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-md border border-[#E6E2D8] bg-[#FAF9F6] p-3">
                    <div className="text-[#5C6460]">Working Days</div>
                    <div className="mt-1 font-mono text-lg font-semibold">
                      {workingCount}
                    </div>
                  </div>
                  <div className="rounded-md border border-[#E6E2D8] bg-[#FAF9F6] p-3">
                    <div className="text-[#5C6460]">Weekly Offs</div>
                    <div className="mt-1 font-mono text-lg font-semibold">
                      {offCount}
                    </div>
                  </div>
                  <div className="rounded-md border border-[#E6E2D8] bg-[#FAF9F6] p-3">
                    <div className="text-[#5C6460]">Leaves / Comp-Off</div>
                    <div className="mt-1 font-mono text-lg font-semibold">
                      {leaveCount}
                    </div>
                  </div>
                  <div className="rounded-md border border-[#E6E2D8] bg-[#FAF9F6] p-3">
                    <div className="text-[#5C6460]">Avg Daily Load</div>
                    <div className="mt-1 font-mono text-lg font-semibold">
                      {avgLoad}/{profileEmp.max_daily_workload}u
                    </div>
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 font-semibold text-[#1E2421]">
                    Assigned Brands &amp; Processes
                  </div>
                  {empAssigns.length === 0 ? (
                    <p className="text-[#5C6460]">
                      Standby / cross-trained backup resource (no dedicated brand lock).
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {empAssigns.map((a) => (
                        <Badge key={a.id} tone="sage">
                          {brandMap.get(a.brand_id)?.name} ·{" "}
                          {procMap.get(a.process_id)?.code} ({a.assignment_role})
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Link
                    href={`/roster?employeeId=${profileEmp.id}`}
                    className="inline-flex h-9 items-center gap-2 rounded-md bg-[#3F5E51] px-3.5 text-xs font-medium text-white hover:bg-[#324C41]"
                  >
                    <Calendar className="h-3.5 w-3.5" />
                    Open Employee Schedule
                  </Link>
                </div>
              </div>
            );
          })()}
      </Modal>
    </div>
  );
}
