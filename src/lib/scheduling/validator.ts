import type {
  Brand,
  BrandProcess,
  DailyBrandProcessCoverage,
  Employee,
  EmployeeAssignment,
  EmployeeAvailability,
  EmployeeSkill,
  LeaveRequest,
  OperationalProcess,
  PublicHoliday,
  RosterAssignment,
  RosterEntry,
  SchedulingConflict,
  ValidationSummary,
  WorkingRule,
} from "@/lib/types";
import { formatLongDate, getMonthDates } from "@/lib/utils";
import {
  areShiftWindowsCompatible,
  getApprovedLeaveForDate,
  getAvailabilityOverrideForDate,
  resolveBrandProcessDayRequirement,
} from "./calendar";

export interface ValidationContext {
  year: number;
  month: number;
  employees: Employee[];
  brands: Brand[];
  processes: OperationalProcess[];
  brand_processes: BrandProcess[];
  working_rules: WorkingRule[];
  employee_skills: EmployeeSkill[];
  employee_assignments: EmployeeAssignment[];
  employee_availability: EmployeeAvailability[];
  leave_requests: LeaveRequest[];
  public_holidays: PublicHoliday[];
  roster_entries: RosterEntry[];
  roster_assignments: RosterAssignment[];
}

export function computeBrandProcessCoverageGrid(
  ctx: ValidationContext
): DailyBrandProcessCoverage[] {
  const dates = getMonthDates(ctx.year, ctx.month);
  const brandMap = new Map(ctx.brands.map((b) => [b.id, b]));
  const processMap = new Map(ctx.processes.map((p) => [p.id, p]));
  const entryByEmpDate = new Map(
    ctx.roster_entries.map((e) => [`${e.employee_id}::${e.roster_date}`, e])
  );

  // Index roster assignments by date::brand::process
  const assignIndex = new Map<string, RosterAssignment[]>();
  for (const ra of ctx.roster_assignments) {
    const key = `${ra.roster_date}::${ra.brand_id}::${ra.process_id}`;
    const arr = assignIndex.get(key) ?? [];
    arr.push(ra);
    assignIndex.set(key, arr);
  }

  // Index configured eligible employees per brand::process
  const configuredAssignIndex = new Map<string, EmployeeAssignment[]>();
  for (const ea of ctx.employee_assignments) {
    if (!ea.is_active) continue;
    const key = `${ea.brand_id}::${ea.process_id}`;
    const arr = configuredAssignIndex.get(key) ?? [];
    arr.push(ea);
    configuredAssignIndex.set(key, arr);
  }

  const results: DailyBrandProcessCoverage[] = [];

  for (const bp of ctx.brand_processes) {
    const brand = brandMap.get(bp.brand_id);
    const process = processMap.get(bp.process_id);
    if (!brand || !process || !brand.is_active || !bp.is_active || !process.is_active) {
      continue;
    }

    const configuredForBP = configuredAssignIndex.get(`${brand.id}::${process.id}`) ?? [];

    for (const dateStr of dates) {
      const req = resolveBrandProcessDayRequirement(
        brand,
        bp,
        process,
        ctx.working_rules,
        ctx.public_holidays,
        dateStr
      );

      const dayAssignments = assignIndex.get(`${dateStr}::${brand.id}::${process.id}`) ?? [];
      // Only count employees whose roster entry on that date is actually 'working'
      const workingEmpIds = Array.from(
        new Set(
          dayAssignments
            .filter((ra) => {
              const entry = entryByEmpDate.get(`${ra.employee_id}::${dateStr}`);
              return entry?.day_status === "working";
            })
            .map((ra) => ra.employee_id)
        )
      );

      // Count how many configured employees are actually available on this date
      let availableConfiguredCount = 0;
      for (const ea of configuredForBP) {
        const leave = getApprovedLeaveForDate(ea.employee_id, dateStr, ctx.leave_requests);
        const override = getAvailabilityOverrideForDate(
          ea.employee_id,
          dateStr,
          ctx.employee_availability
        );
        const entry = entryByEmpDate.get(`${ea.employee_id}::${dateStr}`);
        const isUnavailable =
          Boolean(leave) ||
          override?.availability_type === "unavailable" ||
          override?.availability_type === "comp_off" ||
          entry?.day_status === "leave" ||
          entry?.day_status === "comp_off" ||
          entry?.day_status === "weekly_off";
        if (!isUnavailable) {
          availableConfiguredCount++;
        }
      }

      const actualStaff = workingEmpIds.length;
      const gap = req.is_operating ? Math.max(0, req.required_staff - actualStaff) : 0;

      let status: DailyBrandProcessCoverage["status"] = "non_operating";
      if (req.is_holiday && !req.is_operating) {
        status = "holiday";
      } else if (!req.is_operating) {
        status = "non_operating";
      } else if (actualStaff >= req.required_staff) {
        status = "covered";
      } else if (actualStaff > 0) {
        status = "understaffed";
      } else {
        status = "uncovered";
      }

      results.push({
        date: dateStr,
        brand_id: brand.id,
        brand_name: brand.name,
        pod_id: brand.pod_id,
        process_id: process.id,
        process_code: process.code,
        process_name: process.name,
        is_operating: req.is_operating,
        is_holiday: req.is_holiday,
        holiday_name: req.holiday_name,
        required_staff: req.required_staff,
        actual_staff: actualStaff,
        assigned_employee_ids: workingEmpIds,
        available_assigned_count: availableConfiguredCount,
        gap,
        status,
      });
    }
  }

  return results;
}

export function validateRosterPeriod(ctx: ValidationContext): ValidationSummary {
  const dates = getMonthDates(ctx.year, ctx.month);
  const employeeMap = new Map(ctx.employees.map((e) => [e.id, e]));
  const brandMap = new Map(ctx.brands.map((b) => [b.id, b]));
  const processMap = new Map(ctx.processes.map((p) => [p.id, p]));
  const bpMap = new Map(
    ctx.brand_processes.map((bp) => [`${bp.brand_id}::${bp.process_id}`, bp])
  );

  // Skill lookup: employee_id -> Set<process_id>
  const skillsByEmployee = new Map<string, Set<string>>();
  for (const sk of ctx.employee_skills) {
    const set = skillsByEmployee.get(sk.employee_id) ?? new Set<string>();
    set.add(sk.process_id);
    skillsByEmployee.set(sk.employee_id, set);
  }

  // Configured assignments by brand::process
  const configuredByBP = new Map<string, EmployeeAssignment[]>();
  for (const ea of ctx.employee_assignments) {
    if (!ea.is_active) continue;
    const key = `${ea.brand_id}::${ea.process_id}`;
    const list = configuredByBP.get(key) ?? [];
    list.push(ea);
    configuredByBP.set(key, list);
  }

  const conflicts: SchedulingConflict[] = [];
  let seq = 1;
  const nextId = (prefix: string) => `${prefix}-${seq++}`;

  // Group roster assignments by employee::date
  const assignByEmpDate = new Map<string, RosterAssignment[]>();
  for (const ra of ctx.roster_assignments) {
    const key = `${ra.employee_id}::${ra.roster_date}`;
    const arr = assignByEmpDate.get(key) ?? [];
    arr.push(ra);
    assignByEmpDate.set(key, arr);
  }

  // 1. Per-employee daily checks (Hard + Soft)
  const entryMap = new Map(
    ctx.roster_entries.map((e) => [`${e.employee_id}::${e.roster_date}`, e])
  );

  for (const emp of ctx.employees) {
    if (emp.employment_status !== "active") continue;
    let consecutiveWorkDays = 0;

    for (const dateStr of dates) {
      const entry = entryMap.get(`${emp.id}::${dateStr}`);
      const dayAssignments = assignByEmpDate.get(`${emp.id}::${dateStr}`) ?? [];
      const approvedLeave = getApprovedLeaveForDate(emp.id, dateStr, ctx.leave_requests);
      const availOverride = getAvailabilityOverrideForDate(
        emp.id,
        dateStr,
        ctx.employee_availability
      );

      const isWorking = entry?.day_status === "working";
      if (isWorking) {
        consecutiveWorkDays++;
        if (consecutiveWorkDays === 7) {
          conflicts.push({
            id: nextId("soft"),
            severity: "warning",
            is_hard: false,
            code: "CONSECUTIVE_WORK_DAYS_EXCEEDED",
            date: dateStr,
            brand_id: null,
            brand_name: null,
            process_id: null,
            process_name: null,
            employee_id: emp.id,
            employee_name: emp.full_name,
            pod_id: emp.pod_id,
            message: `${emp.full_name} is scheduled for 7+ consecutive working days through ${formatLongDate(dateStr)} without a weekly off.`,
            resolution_hint: `Assign a weekly off or arrange cross-trained backup coverage in ${emp.pod_id ? "the pod" : "another pod"}.`,
          });
        }
      } else {
        consecutiveWorkDays = 0;
      }

      // Check leave / unavailability conflicts
      if (isWorking && (approvedLeave || availOverride?.availability_type === "unavailable" || availOverride?.availability_type === "comp_off")) {
        const reasonLabel = approvedLeave
          ? `approved ${approvedLeave.leave_type.replace("_", " ")}`
          : availOverride?.availability_type === "comp_off"
            ? "approved comp-off"
            : "marked unavailable";
        conflicts.push({
          id: nextId("hard"),
          severity: "critical",
          is_hard: true,
          code: "LEAVE_CONFLICT",
          date: dateStr,
          brand_id: dayAssignments[0]?.brand_id ?? null,
          brand_name: dayAssignments[0] ? brandMap.get(dayAssignments[0].brand_id)?.name ?? null : null,
          process_id: dayAssignments[0]?.process_id ?? null,
          process_name: dayAssignments[0] ? processMap.get(dayAssignments[0].process_id)?.name ?? null : null,
          employee_id: emp.id,
          employee_name: emp.full_name,
          pod_id: emp.pod_id,
          message: `${emp.full_name} is scheduled to work on ${formatLongDate(dateStr)} while on ${reasonLabel}.`,
          resolution_hint: `Change ${emp.full_name}'s day status to leave/comp-off and assign an eligible backup.`,
        });
      }

      // Check assignments present when entry is non-working
      if (entry && !isWorking && dayAssignments.length > 0) {
        conflicts.push({
          id: nextId("hard"),
          severity: "critical",
          is_hard: true,
          code: "INCOMPATIBLE_SHIFT_OR_OVERLAP",
          date: dateStr,
          brand_id: dayAssignments[0].brand_id,
          brand_name: brandMap.get(dayAssignments[0].brand_id)?.name ?? null,
          process_id: dayAssignments[0].process_id,
          process_name: processMap.get(dayAssignments[0].process_id)?.name ?? null,
          employee_id: emp.id,
          employee_name: emp.full_name,
          pod_id: emp.pod_id,
          message: `${emp.full_name} has active process assignments on ${formatLongDate(dateStr)} even though their day status is "${entry.day_status}".`,
          resolution_hint: "Remove process allocations on non-working days or switch status to working.",
        });
      }

      // Check skill qualification, shift compatibility, workload capacity, holiday over-assignment
      if (isWorking) {
        const empSkills = skillsByEmployee.get(emp.id) ?? new Set<string>();
        let totalWorkload = 0;
        const seenWindows: Array<RosterAssignment["shift_window"]> = [];
        const seenBP = new Set<string>();

        for (const ra of dayAssignments) {
          const brand = brandMap.get(ra.brand_id);
          const proc = processMap.get(ra.process_id);
          totalWorkload += ra.workload_units;

          // Skill check
          if (!empSkills.has(ra.process_id)) {
            conflicts.push({
              id: nextId("hard"),
              severity: "critical",
              is_hard: true,
              code: "UNQUALIFIED_ASSIGNMENT",
              date: dateStr,
              brand_id: ra.brand_id,
              brand_name: brand?.name ?? null,
              process_id: ra.process_id,
              process_name: proc?.name ?? null,
              employee_id: emp.id,
              employee_name: emp.full_name,
              pod_id: emp.pod_id,
              message: `${emp.full_name} is assigned to ${proc?.name ?? "process"} for ${brand?.name ?? "brand"} on ${formatLongDate(dateStr)}, but lacks that skill qualification.`,
              resolution_hint: `Reassign to a qualified employee or certify ${emp.full_name} for ${proc?.name ?? "this process"}.`,
            });
          }

          // Duplicate or incompatible shift windows
          const bpKey = `${ra.brand_id}::${ra.process_id}`;
          if (seenBP.has(bpKey) || !areShiftWindowsCompatible(seenWindows, ra.shift_window)) {
            conflicts.push({
              id: nextId("hard"),
              severity: "critical",
              is_hard: true,
              code: "INCOMPATIBLE_SHIFT_OR_OVERLAP",
              date: dateStr,
              brand_id: ra.brand_id,
              brand_name: brand?.name ?? null,
              process_id: ra.process_id,
              process_name: proc?.name ?? null,
              employee_id: emp.id,
              employee_name: emp.full_name,
              pod_id: emp.pod_id,
              message: `${emp.full_name} has incompatible or overlapping shift assignments on ${formatLongDate(dateStr)} (${seenWindows.join(", ")} vs ${ra.shift_window}).`,
              resolution_hint: "Split conflicting shift windows across two employees.",
            });
          }
          seenBP.add(bpKey);
          seenWindows.push(ra.shift_window);

          // Check if brand+process is actually closed / public holiday
          const bp = bpMap.get(bpKey);
          if (brand && proc && bp) {
            const req = resolveBrandProcessDayRequirement(
              brand,
              bp,
              proc,
              ctx.working_rules,
              ctx.public_holidays,
              dateStr
            );
            if (!req.is_operating) {
              conflicts.push({
                id: nextId("soft"),
                severity: "info",
                is_hard: false,
                code: "UNNECESSARY_ASSIGNMENT_ON_HOLIDAY",
                date: dateStr,
                brand_id: brand.id,
                brand_name: brand.name,
                process_id: proc.id,
                process_name: proc.name,
                employee_id: emp.id,
                employee_name: emp.full_name,
                pod_id: brand.pod_id,
                message: `${emp.full_name} is allocated to ${brand.name} (${proc.code}) on ${formatLongDate(dateStr)}, which is ${req.is_holiday ? `a public holiday (${req.holiday_name})` : "a non-operating day"}.`,
                resolution_hint: "Remove unnecessary allocation on non-operating day.",
              });
            }
          }
        }

        if (totalWorkload > emp.max_daily_workload || dayAssignments.length > emp.max_concurrent_processes) {
          conflicts.push({
            id: nextId("hard"),
            severity: "critical",
            is_hard: true,
            code: "OVER_CAPACITY",
            date: dateStr,
            brand_id: dayAssignments[0]?.brand_id ?? null,
            brand_name: dayAssignments[0] ? brandMap.get(dayAssignments[0].brand_id)?.name ?? null : null,
            process_id: null,
            process_name: null,
            employee_id: emp.id,
            employee_name: emp.full_name,
            pod_id: emp.pod_id,
            message: `${emp.full_name} exceeds daily capacity on ${formatLongDate(dateStr)} (${totalWorkload}/${emp.max_daily_workload} workload units across ${dayAssignments.length}/${emp.max_concurrent_processes} concurrent processes).`,
            resolution_hint: "Offload one brand/process allocation to a backup specialist.",
          });
        }
      }

      // Soft check: weekly-off preference missed
      if (
        entry?.day_status === "weekly_off" &&
        emp.preferred_weekly_off_day !== null &&
        new Date(`${dateStr}T00:00:00Z`).getUTCDay() !== emp.preferred_weekly_off_day
      ) {
        // Keep this lightweight as info/soft conflict only if employee had working days on preferred off day
        const prefEntry = dates.find(
          (d) =>
            d.slice(0, 7) === dateStr.slice(0, 7) &&
            Math.abs(Number(d.slice(8, 10)) - Number(dateStr.slice(8, 10))) <= 6 &&
            new Date(`${d}T00:00:00Z`).getUTCDay() === emp.preferred_weekly_off_day
        );
        if (prefEntry && entryMap.get(`${emp.id}::${prefEntry}`)?.day_status === "working") {
          conflicts.push({
            id: nextId("soft"),
            severity: "info",
            is_hard: false,
            code: "WEEKLY_OFF_PREFERENCE_MISSED",
            date: dateStr,
            brand_id: null,
            brand_name: null,
            process_id: null,
            process_name: null,
            employee_id: emp.id,
            employee_name: emp.full_name,
            pod_id: emp.pod_id,
            message: `${emp.full_name}'s weekly off was placed on ${formatLongDate(dateStr)} instead of their preferred day to protect required client coverage.`,
            resolution_hint: "Add cross-trained backup support if preferred weekly off must be honored.",
          });
        }
      }
    }
  }

  // 2. Brand + Process daily coverage validation
  const coverageGrid = computeBrandProcessCoverageGrid(ctx);
  let totalRequiredSlots = 0;
  let totalFilledSlots = 0;
  const dailyTotals = new Map<string, { req: number; filled: number; gap: number }>();

  for (const d of dates) {
    dailyTotals.set(d, { req: 0, filled: 0, gap: 0 });
  }

  for (const cell of coverageGrid) {
    const dt = dailyTotals.get(cell.date)!;
    if (cell.is_operating) {
      totalRequiredSlots += cell.required_staff;
      const cappedActual = Math.min(cell.actual_staff, cell.required_staff);
      totalFilledSlots += cappedActual;
      dt.req += cell.required_staff;
      dt.filled += cappedActual;
      dt.gap += cell.gap;
    }

    if (cell.gap > 0) {
      const configured = configuredByBP.get(`${cell.brand_id}::${cell.process_id}`) ?? [];
      let reasonDetail = "";
      if (configured.length === 0) {
        reasonDetail = "No employee is currently assigned to this brand and process.";
      } else {
        const reasons = configured.map((ea) => {
          const emp = employeeMap.get(ea.employee_id);
          const name = emp?.full_name ?? "Assigned employee";
          const leave = getApprovedLeaveForDate(ea.employee_id, cell.date, ctx.leave_requests);
          const ov = getAvailabilityOverrideForDate(
            ea.employee_id,
            cell.date,
            ctx.employee_availability
          );
          const entry = entryMap.get(`${ea.employee_id}::${cell.date}`);
          if (leave) return `${name} is on approved ${leave.leave_type.replace("_", " ")}`;
          if (ov?.availability_type === "comp_off" || entry?.day_status === "comp_off") {
            return `${name} is on comp-off`;
          }
          if (ov?.availability_type === "unavailable") return `${name} is marked unavailable`;
          if (entry?.day_status === "weekly_off") return `${name} is on weekly off`;
          return `${name} is at capacity or allocated elsewhere`;
        });
        const prefix =
          configured.length === 1
            ? "Its only assigned employee"
            : `Assigned team (${configured.length})`;
        reasonDetail = `${prefix}: ${reasons.join("; ")}.`;
      }

      conflicts.push({
        id: nextId("hard"),
        severity: "critical",
        is_hard: true,
        code: "COVERAGE_GAP",
        date: cell.date,
        brand_id: cell.brand_id,
        brand_name: cell.brand_name,
        process_id: cell.process_id,
        process_name: cell.process_name,
        employee_id: configured[0]?.employee_id ?? null,
        employee_name: configured[0]
          ? employeeMap.get(configured[0].employee_id)?.full_name ?? null
          : null,
        pod_id: cell.pod_id,
        required_staff: cell.required_staff,
        actual_staff: cell.actual_staff,
        message: `${cell.brand_name} requires ${cell.process_name} coverage on ${formatLongDate(cell.date)} (required: ${cell.required_staff}, assigned: ${cell.actual_staff}). ${reasonDetail}`,
        resolution_hint: `Assign an eligible backup with ${cell.process_code} skill or adjust weekly off / staffing in What-If Simulator.`,
      });
    }
  }

  // 3. Single-employee dependency risk detection
  const brandAssignedEmps = new Map<string, Set<string>>();
  const brandProcessNames = new Map<string, Set<string>>();
  for (const ea of ctx.employee_assignments) {
    if (!ea.is_active) continue;
    const emp = employeeMap.get(ea.employee_id);
    if (!emp || emp.employment_status !== "active") continue;
    const set = brandAssignedEmps.get(ea.brand_id) ?? new Set<string>();
    set.add(ea.employee_id);
    brandAssignedEmps.set(ea.brand_id, set);

    const pName = processMap.get(ea.process_id)?.code ?? "";
    const pSet = brandProcessNames.get(ea.brand_id) ?? new Set<string>();
    if (pName) pSet.add(pName);
    brandProcessNames.set(ea.brand_id, pSet);
  }

  const singleEmployeeDependencies: ValidationSummary["single_employee_dependencies"] = [];
  for (const brand of ctx.brands) {
    if (!brand.is_active) continue;
    const assigned = Array.from(brandAssignedEmps.get(brand.id) ?? []);
    if (assigned.length === 1) {
      const soleEmpId = assigned[0];
      const soleEmp = employeeMap.get(soleEmpId);
      const neededProcessIds = ctx.brand_processes
        .filter((bp) => bp.brand_id === brand.id && bp.is_active)
        .map((bp) => bp.process_id);

      // Count other active employees in company who hold ALL or ANY of those skills
      const qualifiedBackups = ctx.employees.filter((e) => {
        if (e.id === soleEmpId || e.employment_status !== "active") return false;
        const sk = skillsByEmployee.get(e.id);
        return sk ? neededProcessIds.every((pid) => sk.has(pid)) : false;
      }).length;

      singleEmployeeDependencies.push({
        brand_id: brand.id,
        brand_name: brand.name,
        pod_id: brand.pod_id,
        employee_id: soleEmpId,
        employee_name: soleEmp?.full_name ?? "Unknown",
        process_names: Array.from(brandProcessNames.get(brand.id) ?? []),
        qualified_backup_count: qualifiedBackups,
      });

      if (qualifiedBackups === 0) {
        conflicts.push({
          id: nextId("soft"),
          severity: "warning",
          is_hard: false,
          code: "SINGLE_EMPLOYEE_DEPENDENCY",
          date: null,
          brand_id: brand.id,
          brand_name: brand.name,
          process_id: null,
          process_name: null,
          employee_id: soleEmpId,
          employee_name: soleEmp?.full_name ?? null,
          pod_id: brand.pod_id,
          message: `${brand.name} relies solely on ${soleEmp?.full_name ?? "one employee"} across ${Array.from(brandProcessNames.get(brand.id) ?? []).join(", ")} with zero fully cross-trained backups.`,
          resolution_hint: "Cross-train at least one pod colleague on all processes for this brand.",
        });
      }
    }
  }

  const hardConflictCount = conflicts.filter((c) => c.is_hard).length;
  const softConflictCount = conflicts.filter((c) => !c.is_hard).length;
  const coverageScore =
    totalRequiredSlots === 0
      ? 100
      : Number(((totalFilledSlots / totalRequiredSlots) * 100).toFixed(2));

  const dailySummary: ValidationSummary["daily_summary"] = dates.map((d) => {
    const dt = dailyTotals.get(d) ?? { req: 0, filled: 0, gap: 0 };
    const pct = dt.req === 0 ? 100 : Number(((dt.filled / dt.req) * 100).toFixed(1));
    let status: "healthy" | "partial" | "critical" | "non_operating" = "healthy";
    if (dt.req === 0) status = "non_operating";
    else if (dt.gap === 0) status = "healthy";
    else if (dt.filled > 0) status = "partial";
    else status = "critical";

    return {
      date: d,
      required_slots: dt.req,
      filled_slots: dt.filled,
      gap_slots: dt.gap,
      coverage_pct: pct,
      status,
    };
  });

  return {
    is_valid: hardConflictCount === 0,
    coverage_score: coverageScore,
    total_required_slots: totalRequiredSlots,
    total_filled_slots: totalFilledSlots,
    hard_conflict_count: hardConflictCount,
    soft_conflict_count: softConflictCount,
    conflicts,
    single_employee_dependencies: singleEmployeeDependencies,
    daily_summary: dailySummary,
  };
}
