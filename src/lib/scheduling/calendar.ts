import type {
  Brand,
  BrandProcess,
  EmployeeAvailability,
  LeaveRequest,
  OperationalProcess,
  PublicHoliday,
  ShiftWindow,
  WorkingRule,
} from "@/lib/types";
import { getDayOfWeek, isDateInRange } from "@/lib/utils";

export interface ResolvedDayRequirement {
  is_operating: boolean;
  is_holiday: boolean;
  holiday_name: string | null;
  required_staff: number;
  workload_units: number;
  shift_window: ShiftWindow;
  rule_source: "process_override" | "brand_default" | "fallback";
}

export function resolveWorkingRule(
  brandId: string,
  processId: string,
  workingRules: WorkingRule[]
): { rule: WorkingRule | null; source: "process_override" | "brand_default" | "fallback" } {
  const processRule = workingRules.find(
    (r) => r.brand_id === brandId && r.process_id === processId
  );
  if (processRule) {
    return { rule: processRule, source: "process_override" };
  }
  const brandRule = workingRules.find(
    (r) => r.brand_id === brandId && r.process_id === null
  );
  if (brandRule) {
    return { rule: brandRule, source: "brand_default" };
  }
  return { rule: null, source: "fallback" };
}

export function isPublicHolidayForBrand(
  brand: Brand,
  dateStr: string,
  publicHolidays: PublicHoliday[]
): PublicHoliday | null {
  // Match brand-specific holiday calendar first; if brand has none, match global (null) holidays
  if (brand.holiday_calendar_id) {
    const specific = publicHolidays.find(
      (h) =>
        h.holiday_calendar_id === brand.holiday_calendar_id &&
        h.holiday_date === dateStr &&
        !h.is_optional
    );
    if (specific) return specific;
  }
  const globalHol = publicHolidays.find(
    (h) =>
      h.holiday_calendar_id === null &&
      h.holiday_date === dateStr &&
      !h.is_optional
  );
  return globalHol ?? null;
}

export function resolveBrandProcessDayRequirement(
  brand: Brand,
  brandProcess: BrandProcess,
  process: OperationalProcess,
  workingRules: WorkingRule[],
  publicHolidays: PublicHoliday[],
  dateStr: string
): ResolvedDayRequirement {
  const workloadUnits = brandProcess.workload_weight ?? process.default_workload_weight ?? 35;

  if (!brand.is_active || !brandProcess.is_active || !process.is_active) {
    return {
      is_operating: false,
      is_holiday: false,
      holiday_name: null,
      required_staff: 0,
      workload_units: workloadUnits,
      shift_window: "full_day",
      rule_source: "fallback",
    };
  }

  const { rule, source } = resolveWorkingRule(brand.id, process.id, workingRules);
  const dow = getDayOfWeek(dateStr); // 0=Sun..6=Sat
  const holiday = isPublicHolidayForBrand(brand, dateStr, publicHolidays);

  const operatingDays = rule?.operating_days ?? [0, 1, 2, 3, 4, 5, 6];
  const observeHolidays = rule?.observe_public_holidays ?? false;
  const shiftWindow = rule?.shift_window ?? "full_day";

  if (observeHolidays && holiday) {
    return {
      is_operating: false,
      is_holiday: true,
      holiday_name: holiday.name,
      required_staff: 0,
      workload_units: workloadUnits,
      shift_window: shiftWindow,
      rule_source: source,
    };
  }

  if (!operatingDays.includes(dow)) {
    return {
      is_operating: false,
      is_holiday: Boolean(holiday && observeHolidays),
      holiday_name: holiday && observeHolidays ? holiday.name : null,
      required_staff: 0,
      workload_units: workloadUnits,
      shift_window: shiftWindow,
      rule_source: source,
    };
  }

  let requiredStaff = brandProcess.min_daily_staff ?? 1;
  if (rule) {
    const specificDateMin = rule.day_specific_min_staff?.[dateStr];
    const specificDowMin = rule.day_specific_min_staff?.[String(dow)];
    if (typeof specificDateMin === "number") {
      requiredStaff = specificDateMin;
    } else if (typeof specificDowMin === "number") {
      requiredStaff = specificDowMin;
    } else if (dow === 0) {
      requiredStaff = rule.min_staff_sunday ?? brandProcess.min_daily_staff;
    } else if (dow === 6) {
      requiredStaff = rule.min_staff_saturday ?? brandProcess.min_daily_staff;
    } else {
      requiredStaff = rule.min_staff_weekday ?? brandProcess.min_daily_staff;
    }
  }

  return {
    is_operating: requiredStaff > 0,
    is_holiday: Boolean(holiday),
    holiday_name: holiday ? holiday.name : null,
    required_staff: Math.max(0, requiredStaff),
    workload_units: workloadUnits,
    shift_window: shiftWindow,
    rule_source: source,
  };
}

export function getApprovedLeaveForDate(
  employeeId: string,
  dateStr: string,
  leaveRequests: LeaveRequest[]
): LeaveRequest | null {
  return (
    leaveRequests.find(
      (lr) =>
        lr.employee_id === employeeId &&
        lr.status === "approved" &&
        isDateInRange(dateStr, lr.start_date, lr.end_date)
    ) ?? null
  );
}

export function getAvailabilityOverrideForDate(
  employeeId: string,
  dateStr: string,
  availabilityList: EmployeeAvailability[]
): EmployeeAvailability | null {
  return (
    availabilityList.find(
      (a) => a.employee_id === employeeId && a.availability_date === dateStr
    ) ?? null
  );
}

export function areShiftWindowsCompatible(
  existingWindows: ShiftWindow[],
  candidate: ShiftWindow
): boolean {
  if (existingWindows.length === 0) return true;
  // Exclusive split shifts: morning and evening cannot be worked by the same employee on the same day
  if (candidate === "morning" && existingWindows.includes("evening")) return false;
  if (candidate === "evening" && existingWindows.includes("morning")) return false;
  return true;
}
