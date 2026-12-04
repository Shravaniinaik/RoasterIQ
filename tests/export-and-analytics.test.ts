import { describe, expect, it } from "vitest";
import { buildSeedDataset } from "@/lib/db/seed-data";
import { generateReportsWorkbookBuffer, generateRosterWorkbookBuffer } from "@/lib/export";
import { computeDashboardAndReports } from "@/lib/scheduling/analytics";

describe("RosterIQ Analytics & Export", () => {
  it("computes real KPI metrics and brand coverage from seed dataset", () => {
    const seed = buildSeedDataset();
    const res = computeDashboardAndReports(seed, { year: 2026, month: 12 });
    expect(res.kpis.total_employees).toBe(32);
    expect(res.kpis.active_brands).toBe(10);
    expect(res.kpis.operational_pods).toBe(5);
    expect(res.kpis.active_processes).toBe(5);
    expect(res.kpis.roster_completion_pct).toBe(100);
    expect(res.brand_coverage.length).toBe(10);
    expect(res.employee_metrics.length).toBe(32);
  });

  it("exports roster and reports to valid CSV and XLSX buffers", async () => {
    const seed = buildSeedDataset();
    const csv = await generateRosterWorkbookBuffer(seed, 2026, 12, "csv");
    expect(csv.contentType).toContain("text/csv");
    expect(csv.buffer.toString("utf8")).toContain("EMP-001");

    const xlsx = await generateRosterWorkbookBuffer(seed, 2026, 12, "xlsx");
    expect(xlsx.contentType).toContain("spreadsheetml");
    expect(xlsx.buffer.length).toBeGreaterThan(2000);

    const repXlsx = await generateReportsWorkbookBuffer(seed, 2026, 12, "xlsx");
    expect(repXlsx.buffer.length).toBeGreaterThan(2000);
  });
});
