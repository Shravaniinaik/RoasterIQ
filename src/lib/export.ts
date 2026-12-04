import ExcelJS from "exceljs";
import type { WorkspaceDataset } from "@/lib/types";
import { getMonthDates } from "@/lib/utils";
import { computeDashboardAndReports, pickPeriodForMonth } from "./scheduling/analytics";

export async function generateRosterWorkbookBuffer(
  dataset: WorkspaceDataset,
  year: number,
  month: number,
  format: "csv" | "xlsx",
  filters?: { podId?: string; brandId?: string; processId?: string }
): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
  const period = pickPeriodForMonth(dataset, year, month);
  const dates = getMonthDates(year, month);
  const podMap = new Map(dataset.pods.map((p) => [p.id, p]));
  const brandMap = new Map(dataset.brands.map((b) => [b.id, b]));
  const procMap = new Map(dataset.processes.map((p) => [p.id, p]));

  let employees = dataset.employees.filter((e) => e.employment_status === "active");
  if (filters?.podId) {
    employees = employees.filter((e) => e.pod_id === filters.podId);
  }
  if (filters?.brandId) {
    employees = employees.filter((e) =>
      dataset.employee_assignments.some(
        (ea) => ea.is_active && ea.employee_id === e.id && ea.brand_id === filters.brandId
      )
    );
  }
  if (filters?.processId) {
    employees = employees.filter((e) =>
      dataset.employee_assignments.some(
        (ea) => ea.is_active && ea.employee_id === e.id && ea.process_id === filters.processId
      )
    );
  }

  const entryMap = new Map(
    dataset.roster_entries
      .filter((e) => period && e.roster_period_id === period.id)
      .map((e) => [`${e.employee_id}::${e.roster_date}`, e])
  );
  const assignMap = new Map<string, string[]>();
  for (const ra of dataset.roster_assignments) {
    if (!period || ra.roster_period_id !== period.id) continue;
    const key = `${ra.employee_id}::${ra.roster_date}`;
    const bCode = brandMap.get(ra.brand_id)?.code ?? "BRAND";
    const pCode = procMap.get(ra.process_id)?.code ?? "PROC";
    const arr = assignMap.get(key) ?? [];
    arr.push(`${bCode}:${pCode}`);
    assignMap.set(key, arr);
  }

  const headers = [
    "Employee Code",
    "Employee Name",
    "Pod",
    "Role",
    ...dates.map((d) => d.slice(5)),
  ];

  const rows = employees.map((emp) => {
    const podName = podMap.get(emp.pod_id)?.name ?? "";
    const dayCells = dates.map((d) => {
      const entry = entryMap.get(`${emp.id}::${d}`);
      if (!entry) return "-";
      if (entry.day_status === "working") {
        const list = assignMap.get(`${emp.id}::${d}`) ?? [];
        return list.length > 0 ? list.join(" + ") : "WORKING";
      }
      return entry.day_status.toUpperCase();
    });
    return [emp.employee_code, emp.full_name, podName, emp.role, ...dayCells];
  });

  const slug = `rosteriq-${year}-${String(month).padStart(2, "0")}`;

  if (format === "csv") {
    const escapeCsv = (val: string) =>
      val.includes(",") || val.includes('"') || val.includes("\n")
        ? `"${val.replace(/"/g, '""')}"`
        : val;
    const csvLines = [
      headers.map(escapeCsv).join(","),
      ...rows.map((r) => r.map((c) => escapeCsv(String(c))).join(",")),
    ];
    return {
      buffer: Buffer.from(csvLines.join("\r\n"), "utf8"),
      contentType: "text/csv; charset=utf-8",
      filename: `${slug}.csv`,
    };
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = "RosterIQ";
  wb.created = new Date();
  const ws = wb.addWorksheet("Monthly Roster");
  ws.addRow(headers);
  ws.getRow(1).font = { bold: true };
  for (const r of rows) {
    ws.addRow(r);
  }
  ws.columns.forEach((col, idx) => {
    col.width = idx < 4 ? 22 : 16;
  });

  // Second sheet: Brand Coverage Summary
  const analytics = computeDashboardAndReports(dataset, { year, month });
  const wsCov = wb.addWorksheet("Brand Coverage");
  wsCov.addRow([
    "Brand Code",
    "Brand Name",
    "Staffing Model",
    "Required Slots",
    "Filled Slots",
    "Gap Slots",
    "Coverage %",
  ]);
  wsCov.getRow(1).font = { bold: true };
  for (const bc of analytics.brand_coverage) {
    wsCov.addRow([
      bc.brand_code,
      bc.brand_name,
      bc.is_single_employee ? "Single-Employee" : `Multi-Employee (${bc.assigned_employee_count})`,
      bc.required_slots,
      bc.filled_slots,
      bc.gap_slots,
      bc.coverage_pct,
    ]);
  }
  wsCov.columns.forEach((col) => {
    col.width = 20;
  });

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return {
    buffer: Buffer.from(arrayBuffer),
    contentType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    filename: `${slug}.xlsx`,
  };
}

export async function generateReportsWorkbookBuffer(
  dataset: WorkspaceDataset,
  year: number,
  month: number,
  format: "csv" | "xlsx"
): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
  const analytics = computeDashboardAndReports(dataset, { year, month });
  const slug = `rosteriq-analytics-${year}-${String(month).padStart(2, "0")}`;

  if (format === "csv") {
    const lines = [
      "Section,Name,Metric1,Metric2,Metric3,Metric4",
      ...analytics.brand_coverage.map(
        (b) =>
          `Brand Coverage,"${b.brand_name}",Required=${b.required_slots},Filled=${b.filled_slots},Gaps=${b.gap_slots},Coverage=${b.coverage_pct}%`
      ),
      ...analytics.employee_metrics.map(
        (e) =>
          `Employee Utilization,"${e.full_name}",WorkingDays=${e.working_days},WeeklyOffs=${e.weekly_off_days},AvgLoad=${e.avg_daily_workload},Util=${e.utilization_pct}%`
      ),
    ];
    return {
      buffer: Buffer.from(lines.join("\r\n"), "utf8"),
      contentType: "text/csv; charset=utf-8",
      filename: `${slug}.csv`,
    };
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = "RosterIQ";
  const wsBrand = wb.addWorksheet("Brand & Process Coverage");
  wsBrand.addRow([
    "Brand",
    "Staffing Type",
    "Required Slots",
    "Filled Slots",
    "Gaps",
    "Coverage %",
  ]);
  wsBrand.getRow(1).font = { bold: true };
  for (const b of analytics.brand_coverage) {
    wsBrand.addRow([
      b.brand_name,
      b.is_single_employee ? "Single Employee" : "Multi Employee",
      b.required_slots,
      b.filled_slots,
      b.gap_slots,
      b.coverage_pct,
    ]);
  }

  const wsEmp = wb.addWorksheet("Workload & Fairness");
  wsEmp.addRow([
    "Employee Code",
    "Name",
    "Working Days",
    "Weekly Offs",
    "Leave Days",
    "Avg Daily Workload",
    "Max Capacity",
    "Utilization %",
  ]);
  wsEmp.getRow(1).font = { bold: true };
  for (const e of analytics.employee_metrics) {
    wsEmp.addRow([
      e.employee_code,
      e.full_name,
      e.working_days,
      e.weekly_off_days,
      e.leave_days,
      e.avg_daily_workload,
      e.max_daily_workload,
      e.utilization_pct,
    ]);
  }

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return {
    buffer: Buffer.from(arrayBuffer),
    contentType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    filename: `${slug}.xlsx`,
  };
}
