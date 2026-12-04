"use client";

import React, { useMemo, useState } from "react";
import {
  Calendar,
  Check,
  Plus,
  Trash2,
  X,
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
  Textarea,
} from "@/components/ui/primitives";
import { useWorkspace } from "@/components/WorkspaceProvider";
import type { AvailabilityType, LeaveType } from "@/lib/types";
import {
  cn,
  formatLongDate,
  formatMonthYear,
  getMonthDates,
} from "@/lib/utils";
import {
  getApprovedLeaveForDate,
  getAvailabilityOverrideForDate,
  isPublicHolidayForBrand,
} from "@/lib/scheduling/calendar";

export default function AvailabilityAndLeavePage() {
  const { dataset, refresh, notify, selectedYear, selectedMonth, setMonthYear } =
    useWorkspace();
  const [tab, setTab] = useState<"leaves" | "calendar" | "holidays">("leaves");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedEmpId, setSelectedEmpId] = useState(
    dataset.employees.find((e) => e.employee_code === "EMP-006")?.id ??
      dataset.employees[0]?.id ??
      ""
  );
  const [selectedBrandId, setSelectedBrandId] = useState(
    dataset.brands[0]?.id ?? ""
  );
  const [impactAlert, setImpactAlert] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Modals
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveForm, setLeaveForm] = useState({
    employee_id: dataset.employees[0]?.id ?? "",
    leave_type: "planned_leave" as LeaveType,
    start_date: "2026-12-20",
    end_date: "2026-12-20",
    status: "pending" as "pending" | "approved",
    reason: "",
  });

  const [overrideModalOpen, setOverrideModalOpen] = useState(false);
  const [overrideForm, setOverrideForm] = useState({
    employee_id: dataset.employees[0]?.id ?? "",
    availability_date: "2026-12-22",
    availability_type: "comp_off" as AvailabilityType,
    reason: "",
  });

  const [holidayModalOpen, setHolidayModalOpen] = useState(false);
  const [holidayForm, setHolidayForm] = useState({
    holiday_calendar_id: dataset.holiday_calendars[0]?.id ?? "",
    holiday_date: "2026-12-26",
    name: "",
    is_optional: false,
  });

  const empMap = useMemo(
    () => new Map(dataset.employees.map((e) => [e.id, e])),
    [dataset.employees]
  );
  const calMap = useMemo(
    () => new Map(dataset.holiday_calendars.map((c) => [c.id, c])),
    [dataset.holiday_calendars]
  );

  const filteredLeaves = useMemo(
    () =>
      dataset.leave_requests.filter((lr) =>
        statusFilter === "all" ? true : lr.status === statusFilter
      ),
    [dataset.leave_requests, statusFilter]
  );

  const monthDates = useMemo(
    () => getMonthDates(selectedYear, selectedMonth),
    [selectedYear, selectedMonth]
  );

  const handleLeaveCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "leave_create", ...leaveForm }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      await refresh();
      setLeaveModalOpen(false);
      if (json.impact?.length) {
        const decImp = json.impact[0];
        setImpactAlert(
          `Roster impact recalculated for ${decImp.name}: ${decImp.hard_conflicts} hard conflict(s), ${decImp.coverage_score}% coverage.`
        );
      }
      notify("sage", "Leave request saved and roster impact analyzed.");
    } catch (err) {
      notify("critical", err instanceof Error ? err.message : "Failed to save leave");
    } finally {
      setSaving(false);
    }
  };

  const handleReviewLeave = async (id: string, status: "approved" | "rejected") => {
    try {
      const res = await fetch("/api/availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "leave_review",
          id,
          status,
          reviewed_by: "Operations Manager",
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      await refresh();
      if (json.impact?.length) {
        const first = json.impact[0];
        setImpactAlert(
          `Leave ${status}. Revalidated ${first.name}: ${first.hard_conflicts} hard conflict(s), ${first.coverage_score}% coverage.`
        );
      }
      notify("sage", `Leave request ${status}.`);
    } catch (err) {
      notify("critical", err instanceof Error ? err.message : "Review failed");
    }
  };

  const handleOverrideSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "availability_upsert", ...overrideForm }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      await refresh();
      setOverrideModalOpen(false);
      notify("sage", "Employee availability override updated and roster revalidated.");
    } catch (err) {
      notify("critical", err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "holiday_create",
          ...holidayForm,
          holiday_calendar_id: holidayForm.holiday_calendar_id || null,
        }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      await refresh();
      setHolidayModalOpen(false);
      notify("sage", "Public holiday added and brand calendars revalidated.");
    } catch (err) {
      notify("critical", err instanceof Error ? err.message : "Failed to add holiday");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteHoliday = async (id: string) => {
    try {
      const res = await fetch(`/api/availability?kind=holiday&id=${id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      await refresh();
      notify("sage", "Public holiday removed.");
    } catch (err) {
      notify("critical", err instanceof Error ? err.message : "Delete failed");
    }
  };

  const selectedBrand = dataset.brands.find((b) => b.id === selectedBrandId);
  const selectedPeriod =
    dataset.roster_periods.find(
      (p) => p.year === selectedYear && p.month === selectedMonth
    ) ?? dataset.roster_periods[0];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Availability, Leave & Holiday Calendars"
        description="Distinguish employee unavailability, comp-offs, and weekly offs from brand-specific public holidays. Approved changes automatically trigger coverage impact revalidation."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setOverrideModalOpen(true)}>
              <Plus className="h-4 w-4" />
              Availability Override
            </Button>
            <Button variant="outline" onClick={() => setHolidayModalOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Public Holiday
            </Button>
            <Button onClick={() => setLeaveModalOpen(true)}>
              <Plus className="h-4 w-4" />
              New Leave Request
            </Button>
          </div>
        }
      />

      {impactAlert && (
        <Banner
          tone="warn"
          title="Roster Revalidation"
          message={impactAlert}
          onDismiss={() => setImpactAlert(null)}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-md border border-[#D5CFC2] bg-white p-0.5">
          {(
            [
              ["leaves", `Leave Requests (${dataset.leave_requests.length})`],
              ["calendar", "Monthly Availability Calendar"],
              ["holidays", `Public Holidays (${dataset.public_holidays.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={cn(
                "rounded px-3 py-1.5 text-xs font-medium transition-colors",
                tab === key
                  ? "bg-[#3F5E51] text-white"
                  : "text-[#5C6460] hover:text-[#1E2421]"
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "leaves" && (
          <Select
            aria-label="Filter leave status"
            className="w-40"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </Select>
        )}
      </div>

      {tab === "leaves" && (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#EFECE4] bg-[#FAF9F6] text-[#5C6460]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Employee</th>
                    <th className="px-3 py-3 font-medium">Type</th>
                    <th className="px-3 py-3 font-medium">Date Range</th>
                    <th className="px-3 py-3 font-medium">Reason</th>
                    <th className="px-3 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Manager Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE4]">
                  {filteredLeaves.map((lr) => {
                    const emp = empMap.get(lr.employee_id);
                    return (
                      <tr key={lr.id} className="hover:bg-[#FAF9F6]">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[#1E2421]">
                            {emp?.full_name ?? "Employee"}
                          </div>
                          <div className="font-mono text-[11px] text-[#5C6460]">
                            {emp?.employee_code}
                          </div>
                        </td>
                        <td className="px-3 py-3 capitalize">
                          {lr.leave_type.replace("_", " ")}
                        </td>
                        <td className="px-3 py-3 font-mono text-[11px]">
                          {formatLongDate(lr.start_date)}
                          {lr.end_date !== lr.start_date
                            ? ` → ${formatLongDate(lr.end_date)}`
                            : ""}
                        </td>
                        <td className="px-3 py-3 text-[#454D49]">{lr.reason}</td>
                        <td className="px-3 py-3">
                          <Badge
                            tone={
                              lr.status === "approved"
                                ? "sage"
                                : lr.status === "pending"
                                  ? "warn"
                                  : "critical"
                            }
                          >
                            {lr.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {lr.status === "pending" ? (
                            <div className="inline-flex gap-1.5">
                              <Button
                                size="sm"
                                onClick={() => handleReviewLeave(lr.id, "approved")}
                              >
                                <Check className="h-3.5 w-3.5" />
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                onClick={() => handleReviewLeave(lr.id, "rejected")}
                              >
                                <X className="h-3.5 w-3.5" />
                                Reject
                              </Button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-[#7B827E]">
                              {lr.reviewed_by ?? "Reviewed"}
                            </span>
                          )}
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

      {tab === "calendar" && (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <CardTitle>
                    Employee vs Brand Holiday Matrix —{" "}
                    {formatMonthYear(selectedYear, selectedMonth)}
                  </CardTitle>
                  <p className="text-xs text-[#5C6460]">
                    Brand holidays only close that brand; multi-brand employees remain available for other 365-day accounts.
                  </p>
                </div>
              </div>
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
                  aria-label="Select Employee"
                  className="w-52"
                  value={selectedEmpId}
                  onChange={(e) => setSelectedEmpId(e.target.value)}
                >
                  {dataset.employees
                    .filter((e) => e.employment_status === "active")
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.full_name} ({e.employee_code})
                      </option>
                    ))}
                </Select>
                <Select
                  aria-label="Compare Brand Holiday Calendar"
                  className="w-48"
                  value={selectedBrandId}
                  onChange={(e) => setSelectedBrandId(e.target.value)}
                >
                  {dataset.brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      Brand: {b.name}
                    </option>
                  ))}
                </Select>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-7">
                {monthDates.map((d) => {
                  const leave = getApprovedLeaveForDate(
                    selectedEmpId,
                    d,
                    dataset.leave_requests
                  );
                  const ov = getAvailabilityOverrideForDate(
                    selectedEmpId,
                    d,
                    dataset.employee_availability
                  );
                  const entry = selectedPeriod
                    ? dataset.roster_entries.find(
                        (e) =>
                          e.roster_period_id === selectedPeriod.id &&
                          e.employee_id === selectedEmpId &&
                          e.roster_date === d
                      )
                    : null;
                  const brandHol = selectedBrand
                    ? isPublicHolidayForBrand(
                        selectedBrand,
                        d,
                        dataset.public_holidays
                      )
                    : null;

                  let tag = entry?.day_status ?? "available";
                  let toneClass = "border-[#E6E2D8] bg-white text-[#1E2421]";
                  if (leave) {
                    tag = leave.leave_type === "comp_off" ? "comp_off" : "leave";
                    toneClass = "border-[#F0D9A8] bg-[#FEF6E6] text-[#9A5B13]";
                  } else if (ov?.availability_type === "comp_off") {
                    tag = "comp_off";
                    toneClass = "border-[#C8D8E4] bg-[#EBF1F5] text-[#35546B]";
                  } else if (entry?.day_status === "weekly_off") {
                    toneClass = "border-[#D5CFC2] bg-[#EFECE6] text-[#5C5850]";
                  } else if (entry?.day_status === "working") {
                    toneClass = "border-[#C8D9D0] bg-[#EBF1EE] text-[#2F4F42]";
                  }

                  return (
                    <div
                      key={d}
                      className={cn(
                        "rounded-md border p-2 text-[11px]",
                        toneClass
                      )}
                    >
                      <div className="flex items-center justify-between font-mono font-semibold">
                        <span>{d.slice(5)}</span>
                        {brandHol && (
                          <span className="rounded bg-[#F3F4E8] px-1 text-[9px] text-[#555C30]">
                            Hol
                          </span>
                        )}
                      </div>
                      <div className="mt-1 capitalize font-medium">
                        {tag.replace(/_/g, " ")}
                      </div>
                      {brandHol && (
                        <div className="mt-0.5 truncate text-[10px] opacity-80">
                          {brandHol.name}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "holidays" && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <Card className="lg:col-span-8">
            <CardHeader>
              <CardTitle>Configured Public Holidays</CardTitle>
              <Badge tone="olive">
                {dataset.public_holidays.length} dates
              </Badge>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#EFECE4] bg-[#FAF9F6] text-[#5C6460]">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Date</th>
                      <th className="px-3 py-2.5 font-medium">Holiday Name</th>
                      <th className="px-3 py-2.5 font-medium">Calendar</th>
                      <th className="px-4 py-2.5 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE4]">
                    {dataset.public_holidays
                      .slice()
                      .sort((a, b) => a.holiday_date.localeCompare(b.holiday_date))
                      .map((h) => (
                        <tr key={h.id}>
                          <td className="px-4 py-2.5 font-mono">
                            {formatLongDate(h.holiday_date)}
                          </td>
                          <td className="px-3 py-2.5 font-medium">{h.name}</td>
                          <td className="px-3 py-2.5">
                            <Badge tone="neutral">
                              {h.holiday_calendar_id
                                ? calMap.get(h.holiday_calendar_id)?.name ??
                                  "Calendar"
                                : "Company Global"}
                            </Badge>
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteHoliday(h.id)}
                              className="rounded p-1 text-[#A83232] hover:bg-[#FDF0F0]"
                              title="Delete holiday"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-4">
            <CardHeader>
              <CardTitle>Availability Overrides</CardTitle>
              <Calendar className="h-4 w-4 text-[#3F5E51]" />
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {dataset.employee_availability.length === 0 ? (
                <p className="text-[#5C6460]">No custom overrides recorded.</p>
              ) : (
                dataset.employee_availability.map((ov) => (
                  <div
                    key={ov.id}
                    className="rounded-md border border-[#EFECE4] bg-[#FAF9F6] p-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">
                        {empMap.get(ov.employee_id)?.full_name}
                      </span>
                      <span className="font-mono text-[11px]">
                        {ov.availability_date}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between">
                      <Badge tone="info">
                        {ov.availability_type.replace(/_/g, " ")}
                      </Badge>
                      <span className="text-[11px] text-[#5C6460] truncate max-w-[140px]">
                        {ov.reason}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* New Leave Modal */}
      <Modal
        open={leaveModalOpen}
        onClose={() => setLeaveModalOpen(false)}
        title="Add Leave / Comp-Off Request"
      >
        <form onSubmit={handleLeaveCreate} className="space-y-3">
          <div>
            <FieldLabel>Employee</FieldLabel>
            <Select
              value={leaveForm.employee_id}
              onChange={(e) =>
                setLeaveForm({ ...leaveForm, employee_id: e.target.value })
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
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel>Leave Type</FieldLabel>
              <Select
                value={leaveForm.leave_type}
                onChange={(e) =>
                  setLeaveForm({
                    ...leaveForm,
                    leave_type: e.target.value as LeaveType,
                  })
                }
              >
                <option value="planned_leave">Planned Leave</option>
                <option value="sick_leave">Sick Leave</option>
                <option value="comp_off">Comp-Off</option>
                <option value="emergency_leave">Emergency Leave</option>
              </Select>
            </div>
            <div>
              <FieldLabel>Initial Status</FieldLabel>
              <Select
                value={leaveForm.status}
                onChange={(e) =>
                  setLeaveForm({
                    ...leaveForm,
                    status: e.target.value as "pending" | "approved",
                  })
                }
              >
                <option value="pending">Pending Approval</option>
                <option value="approved">Immediately Approved</option>
              </Select>
            </div>
            <div>
              <FieldLabel>Start Date</FieldLabel>
              <Input
                type="date"
                required
                value={leaveForm.start_date}
                onChange={(e) =>
                  setLeaveForm({ ...leaveForm, start_date: e.target.value })
                }
              />
            </div>
            <div>
              <FieldLabel>End Date</FieldLabel>
              <Input
                type="date"
                required
                value={leaveForm.end_date}
                onChange={(e) =>
                  setLeaveForm({ ...leaveForm, end_date: e.target.value })
                }
              />
            </div>
          </div>
          <div>
            <FieldLabel>Reason</FieldLabel>
            <Textarea
              rows={2}
              value={leaveForm.reason}
              onChange={(e) =>
                setLeaveForm({ ...leaveForm, reason: e.target.value })
              }
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setLeaveModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Submit Request"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Availability Override Modal */}
      <Modal
        open={overrideModalOpen}
        onClose={() => setOverrideModalOpen(false)}
        title="Configure Employee Availability Override"
      >
        <form onSubmit={handleOverrideSave} className="space-y-3">
          <div>
            <FieldLabel>Employee</FieldLabel>
            <Select
              value={overrideForm.employee_id}
              onChange={(e) =>
                setOverrideForm({ ...overrideForm, employee_id: e.target.value })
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
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel>Date</FieldLabel>
              <Input
                type="date"
                required
                value={overrideForm.availability_date}
                onChange={(e) =>
                  setOverrideForm({
                    ...overrideForm,
                    availability_date: e.target.value,
                  })
                }
              />
            </div>
            <div>
              <FieldLabel>Override Type</FieldLabel>
              <Select
                value={overrideForm.availability_type}
                onChange={(e) =>
                  setOverrideForm({
                    ...overrideForm,
                    availability_type: e.target.value as AvailabilityType,
                  })
                }
              >
                <option value="comp_off">Comp-Off</option>
                <option value="weekly_off_override">Weekly Off Override</option>
                <option value="unavailable">Unavailable</option>
                <option value="available">Available</option>
                <option value="holiday_work_approved">Holiday Work Approved</option>
              </Select>
            </div>
          </div>
          <div>
            <FieldLabel>Notes / Reason</FieldLabel>
            <Input
              value={overrideForm.reason}
              onChange={(e) =>
                setOverrideForm({ ...overrideForm, reason: e.target.value })
              }
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOverrideModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Override"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Public Holiday Modal */}
      <Modal
        open={holidayModalOpen}
        onClose={() => setHolidayModalOpen(false)}
        title="Add Public Holiday"
      >
        <form onSubmit={handleCreateHoliday} className="space-y-3">
          <div>
            <FieldLabel>Holiday Calendar</FieldLabel>
            <Select
              value={holidayForm.holiday_calendar_id}
              onChange={(e) =>
                setHolidayForm({
                  ...holidayForm,
                  holiday_calendar_id: e.target.value,
                })
              }
            >
              <option value="">Company Global (All Calendars)</option>
              {dataset.holiday_calendars.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.region})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <FieldLabel>Holiday Date</FieldLabel>
            <Input
              type="date"
              required
              value={holidayForm.holiday_date}
              onChange={(e) =>
                setHolidayForm({ ...holidayForm, holiday_date: e.target.value })
              }
            />
          </div>
          <div>
            <FieldLabel>Holiday Name</FieldLabel>
            <Input
              required
              placeholder="Boxing Day / Regional Holiday"
              value={holidayForm.name}
              onChange={(e) =>
                setHolidayForm({ ...holidayForm, name: e.target.value })
              }
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setHolidayModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Add Holiday"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
