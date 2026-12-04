import { describe, expect, it } from "vitest";
import { buildSeedDataset } from "@/lib/db/seed-data";
import { generateMonthlyRoster } from "@/lib/scheduling/generator";
import { runSimulation } from "@/lib/scheduling/simulator";
import { computeBrandProcessCoverageGrid, validateRosterPeriod } from "@/lib/scheduling/validator";

describe("RosterIQ Seed & Scheduling Engine", () => {
  it("builds realistic seed dataset satisfying assessment minimums", () => {
    const seed = buildSeedDataset();
    expect(seed.employees.length).toBeGreaterThanOrEqual(30);
    expect(seed.pods.length).toBeGreaterThanOrEqual(5);
    expect(seed.brands.length).toBeGreaterThanOrEqual(10);
    expect(seed.processes.length).toBeGreaterThanOrEqual(4);

    // Check ~80% single-employee brands (8 of 10)
    let singleBrandCount = 0;
    let multiBrandCount = 0;
    for (const b of seed.brands) {
      const assigned = new Set(
        seed.employee_assignments
          .filter((ea) => ea.brand_id === b.id && ea.is_active)
          .map((ea) => ea.employee_id)
      );
      if (assigned.size === 1) singleBrandCount++;
      else if (assigned.size >= 2) multiBrandCount++;
    }
    expect(singleBrandCount).toBe(8);
    expect(multiBrandCount).toBe(2);
    expect(seed.roster_periods.some((p) => p.status === "published")).toBe(true);
  });

  it("TEST 1: Single-employee 365-day brand with approved leave detects critical coverage gap", () => {
    const seed = buildSeedDataset();
    // Velora Botanics (brand 1) has single employee Priya Sharma (EMP-006)
    // Approved leave is pre-seeded on 2026-12-15 and 2026-12-16
    const velora = seed.brands.find((b) => b.code === "VELORA")!;
    const decPeriod = seed.roster_periods.find((p) => p.year === 2026 && p.month === 12)!;
    const decEntries = seed.roster_entries.filter((e) => e.roster_period_id === decPeriod.id);
    const decAssigns = seed.roster_assignments.filter((a) => a.roster_period_id === decPeriod.id);

    // Simulate scenario where Priya is on leave and verify Velora Botanics gap if no backup fills it,
    // or verify validator directly detects gap when Priya is on leave with no backup assigned.
    const priya = seed.employees.find((e) => e.employee_code === "EMP-006")!;
    const strippedAssigns = decAssigns.filter(
      (a) => !(a.brand_id === velora.id && a.roster_date === "2026-12-15")
    );
    const validation = validateRosterPeriod({
      year: 2026,
      month: 12,
      employees: seed.employees,
      brands: seed.brands,
      processes: seed.processes,
      brand_processes: seed.brand_processes,
      working_rules: seed.working_rules,
      employee_skills: seed.employee_skills,
      employee_assignments: seed.employee_assignments,
      employee_availability: seed.employee_availability,
      leave_requests: seed.leave_requests,
      public_holidays: seed.public_holidays,
      roster_entries: decEntries,
      roster_assignments: strippedAssigns,
    });

    const veloraGap = validation.conflicts.find(
      (c) =>
        c.code === "COVERAGE_GAP" &&
        c.brand_id === velora.id &&
        c.date === "2026-12-15"
    );
    expect(veloraGap).toBeDefined();
    expect(veloraGap?.is_hard).toBe(true);
    expect(veloraGap?.message).toContain(priya.full_name);
    expect(validation.is_valid).toBe(false);
  });

  it("TEST 2: 3-employee brand with separate processes isolates affected vs covered processes", () => {
    const seed = buildSeedDataset();
    const trellis = seed.brands.find((b) => b.code === "TRELLIS")!;
    const riya = seed.employees.find((e) => e.employee_code === "EMP-017")!; // CS only
    const csProc = seed.processes.find((p) => p.code === "CS")!;
    const ndrProc = seed.processes.find((p) => p.code === "NDR")!;
    const decPeriod = seed.roster_periods.find((p) => p.year === 2026 && p.month === 12)!;
    const decEntries = seed.roster_entries.filter((e) => e.roster_period_id === decPeriod.id);
    const decAssigns = seed.roster_assignments.filter((a) => a.roster_period_id === decPeriod.id);

    // Make Riya (Trellis CS) unavailable on Dec 14, 2026 (Monday)
    const sim = runSimulation({
      period: decPeriod,
      pods: seed.pods,
      employees: seed.employees,
      brands: seed.brands,
      processes: seed.processes,
      brand_processes: seed.brand_processes,
      working_rules: seed.working_rules,
      employee_skills: seed.employee_skills,
      employee_assignments: seed.employee_assignments,
      employee_availability: seed.employee_availability,
      leave_requests: seed.leave_requests,
      public_holidays: seed.public_holidays,
      roster_entries: decEntries,
      roster_assignments: decAssigns,
      changes: [
        {
          change_type: "employee_unavailable",
          employee_id: riya.id,
          start_date: "2026-12-14",
          end_date: "2026-12-14",
        },
      ],
    });

    // CS should have a gap on Dec 14, while NDR (handled by Pooja) remains unaffected/covered
    const csGap = sim.recommendations.find(
      (r) => r.brand_id === trellis.id && r.process_id === csProc.id && r.date === "2026-12-14"
    );
    const ndrGap = sim.recommendations.find(
      (r) => r.brand_id === trellis.id && r.process_id === ndrProc.id && r.date === "2026-12-14"
    );
    expect(csGap).toBeDefined();
    expect(ndrGap).toBeUndefined();
    expect(csGap?.candidates.length).toBeGreaterThan(0);
  });

  it("TEST 3: Shared process with 2 employees checks whether remaining employee meets min staffing", () => {
    const seed = buildSeedDataset();
    const apexia = seed.brands.find((b) => b.code === "APEXIA")!;
    const csProc = seed.processes.find((p) => p.code === "CS")!;
    const devansh = seed.employees.find((e) => e.employee_code === "EMP-027")!;
    const decPeriod = seed.roster_periods.find((p) => p.year === 2026 && p.month === 12)!;
    const decEntries = seed.roster_entries.filter((e) => e.roster_period_id === decPeriod.id);
    const decAssigns = seed.roster_assignments.filter((a) => a.roster_period_id === decPeriod.id);

    // On Sunday (2026-12-13), Apexia CS min_staff_sunday = 1, so Nandini alone satisfies it.
    // On Monday (2026-12-14), Apexia CS min_staff_weekday = 2, so Devansh leave creates shortfall of 1.
    const sim = runSimulation({
      period: decPeriod,
      pods: seed.pods,
      employees: seed.employees,
      brands: seed.brands,
      processes: seed.processes,
      brand_processes: seed.brand_processes,
      working_rules: seed.working_rules,
      employee_skills: seed.employee_skills,
      employee_assignments: seed.employee_assignments,
      employee_availability: seed.employee_availability,
      leave_requests: seed.leave_requests,
      public_holidays: seed.public_holidays,
      roster_entries: decEntries,
      roster_assignments: decAssigns,
      changes: [
        {
          change_type: "employee_leave",
          employee_id: devansh.id,
          start_date: "2026-12-13",
          end_date: "2026-12-14",
        },
      ],
    });

    const sundayGap = sim.recommendations.find(
      (r) => r.brand_id === apexia.id && r.process_id === csProc.id && r.date === "2026-12-13"
    );
    const mondayGap = sim.recommendations.find(
      (r) => r.brand_id === apexia.id && r.process_id === csProc.id && r.date === "2026-12-14"
    );
    expect(sundayGap).toBeUndefined();
    expect(mondayGap).toBeDefined();
    expect(mondayGap?.shortfall).toBe(1);
  });

  it("TEST 4 & TEST 5: Daily-except-holiday process requires Sunday coverage and demands 0 staff on public holiday", () => {
    const seed = buildSeedDataset();
    const aura = seed.brands.find((b) => b.code === "AURA")!; // daily_except_holidays (India cal)
    const decPeriod = seed.roster_periods.find((p) => p.year === 2026 && p.month === 12)!;
    const decEntries = seed.roster_entries.filter((e) => e.roster_period_id === decPeriod.id);
    const decAssigns = seed.roster_assignments.filter((a) => a.roster_period_id === decPeriod.id);

    const grid = computeBrandProcessCoverageGrid({
      year: 2026,
      month: 12,
      employees: seed.employees,
      brands: [aura],
      processes: seed.processes,
      brand_processes: seed.brand_processes,
      working_rules: seed.working_rules,
      employee_skills: seed.employee_skills,
      employee_assignments: seed.employee_assignments,
      employee_availability: seed.employee_availability,
      leave_requests: seed.leave_requests,
      public_holidays: seed.public_holidays,
      roster_entries: decEntries,
      roster_assignments: decAssigns,
    });

    // Dec 25, 2026 is Christmas Day (Public Holiday) -> required_staff must be 0
    const xmasCells = grid.filter((c) => c.date === "2026-12-25");
    expect(xmasCells.length).toBeGreaterThan(0);
    for (const c of xmasCells) {
      expect(c.is_operating).toBe(false);
      expect(c.required_staff).toBe(0);
      expect(c.status).toBe("holiday");
    }

    // Dec 13, 2026 is Sunday -> Aura Brews operates on Sunday!
    const sundayCells = grid.filter((c) => c.date === "2026-12-13");
    expect(sundayCells.length).toBeGreaterThan(0);
    for (const c of sundayCells) {
      expect(c.is_operating).toBe(true);
      expect(c.required_staff).toBe(1);
    }
  });

  it("TEST 6: Multi-brand employee checks workload and overlapping/incompatible shifts across all brands", () => {
    const seed = buildSeedDataset();
    const karan = seed.employees.find((e) => e.employee_code === "EMP-007")!; // Nuvio + Trellis ACC
    const nuvio = seed.brands.find((b) => b.code === "NUVIO")!;
    const trellis = seed.brands.find((b) => b.code === "TRELLIS")!;
    const csProc = seed.processes.find((p) => p.code === "CS")!;
    const accProc = seed.processes.find((p) => p.code === "ACC")!;

    const decPeriod = seed.roster_periods.find((p) => p.year === 2026 && p.month === 12)!;
    const decEntries = seed.roster_entries
      .filter((e) => e.roster_period_id === decPeriod.id)
      .map((e) => ({ ...e }));
    const decAssigns = seed.roster_assignments
      .filter((a) => a.roster_period_id === decPeriod.id)
      .map((a) => ({ ...a }));

    // Force an over-capacity & incompatible morning/evening conflict on Karan on 2026-12-14 across two brands
    const karanEntry = decEntries.find(
      (e) => e.employee_id === karan.id && e.roster_date === "2026-12-14"
    )!;
    karanEntry.day_status = "working";
    const filtered = decAssigns.filter(
      (a) => !(a.employee_id === karan.id && a.roster_date === "2026-12-14")
    );
    filtered.push(
      {
        id: "test-a1",
        roster_entry_id: karanEntry.id,
        roster_period_id: decPeriod.id,
        employee_id: karan.id,
        roster_date: "2026-12-14",
        brand_id: nuvio.id,
        process_id: csProc.id,
        shift_window: "morning",
        workload_units: 70,
        is_backup_fill: false,
        created_at: new Date().toISOString(),
      },
      {
        id: "test-a2",
        roster_entry_id: karanEntry.id,
        roster_period_id: decPeriod.id,
        employee_id: karan.id,
        roster_date: "2026-12-14",
        brand_id: trellis.id,
        process_id: accProc.id,
        shift_window: "evening",
        workload_units: 70,
        is_backup_fill: false,
        created_at: new Date().toISOString(),
      }
    );

    const validation = validateRosterPeriod({
      year: 2026,
      month: 12,
      employees: seed.employees,
      brands: seed.brands,
      processes: seed.processes,
      brand_processes: seed.brand_processes,
      working_rules: seed.working_rules,
      employee_skills: seed.employee_skills,
      employee_assignments: seed.employee_assignments,
      employee_availability: seed.employee_availability,
      leave_requests: seed.leave_requests,
      public_holidays: seed.public_holidays,
      roster_entries: decEntries,
      roster_assignments: filtered,
    });

    const overCap = validation.conflicts.find(
      (c) => c.code === "OVER_CAPACITY" && c.employee_id === karan.id && c.date === "2026-12-14"
    );
    const shiftOverlap = validation.conflicts.find(
      (c) =>
        c.code === "INCOMPATIBLE_SHIFT_OR_OVERLAP" &&
        c.employee_id === karan.id &&
        c.date === "2026-12-14"
    );
    expect(overCap).toBeDefined();
    expect(shiftOverlap).toBeDefined();
  });

  it("TEST 7: Manual weekly-off change recalculates affected coverage", () => {
    const seed = buildSeedDataset();
    const ananya = seed.employees.find((e) => e.employee_code === "EMP-013")!; // Kanso Living (Mon-Sat)
    const kanso = seed.brands.find((b) => b.code === "KANSO")!;
    const decPeriod = seed.roster_periods.find((p) => p.year === 2026 && p.month === 12)!;
    const decEntries = seed.roster_entries.filter((e) => e.roster_period_id === decPeriod.id);
    const decAssigns = seed.roster_assignments.filter((a) => a.roster_period_id === decPeriod.id);

    // Move Ananya's weekly off from Sunday 2026-12-13 to Monday 2026-12-14 (an operating day!)
    const sim = runSimulation({
      period: decPeriod,
      pods: seed.pods,
      employees: seed.employees,
      brands: seed.brands,
      processes: seed.processes,
      brand_processes: seed.brand_processes,
      working_rules: seed.working_rules,
      employee_skills: seed.employee_skills,
      employee_assignments: seed.employee_assignments,
      employee_availability: seed.employee_availability,
      leave_requests: seed.leave_requests,
      public_holidays: seed.public_holidays,
      roster_entries: decEntries,
      roster_assignments: decAssigns,
      changes: [
        {
          change_type: "weekly_off_change",
          employee_id: ananya.id,
          old_weekly_off_date: "2026-12-13",
          new_weekly_off_date: "2026-12-14",
        },
      ],
    });

    const mondayGaps = sim.recommendations.filter(
      (r) => r.brand_id === kanso.id && r.date === "2026-12-14"
    );
    expect(mondayGaps.length).toBeGreaterThan(0);
    expect(sim.delta.affected_brand_ids).toContain(kanso.id);
    expect(sim.delta.affected_dates).toContain("2026-12-14");
  });

  it("TEST 8: When no eligible backup exists, simulator reports manual_intervention_required and unresolved conflict", () => {
    const seed = buildSeedDataset();
    const apexia = seed.brands.find((b) => b.code === "APEXIA")!;
    const vipProc = seed.processes.find((p) => p.code === "VIP")!;
    const harsh = seed.employees.find((e) => e.employee_code === "EMP-029")!;
    // Remove VIP skill from everyone else so literally no eligible backup exists
    const restrictedSkills = seed.employee_skills.filter(
      (s) => !(s.process_id === vipProc.id && s.employee_id !== harsh.id)
    );
    const decPeriod = seed.roster_periods.find((p) => p.year === 2026 && p.month === 12)!;
    const decEntries = seed.roster_entries.filter((e) => e.roster_period_id === decPeriod.id);
    const decAssigns = seed.roster_assignments.filter((a) => a.roster_period_id === decPeriod.id);

    const sim = runSimulation({
      period: decPeriod,
      pods: seed.pods,
      employees: seed.employees,
      brands: seed.brands,
      processes: seed.processes,
      brand_processes: seed.brand_processes,
      working_rules: seed.working_rules,
      employee_skills: restrictedSkills,
      employee_assignments: seed.employee_assignments,
      employee_availability: seed.employee_availability,
      leave_requests: seed.leave_requests,
      public_holidays: seed.public_holidays,
      roster_entries: decEntries,
      roster_assignments: decAssigns,
      changes: [
        {
          change_type: "employee_unavailable",
          employee_id: harsh.id,
          start_date: "2026-12-14",
          end_date: "2026-12-14",
        },
      ],
    });

    const vipGap = sim.recommendations.find(
      (r) => r.brand_id === apexia.id && r.process_id === vipProc.id && r.date === "2026-12-14"
    );
    expect(vipGap).toBeDefined();
    expect(vipGap?.candidates).toHaveLength(0);
    expect(vipGap?.manual_intervention_required).toBe(true);
    expect(sim.can_apply_cleanly).toBe(false);
  });

  it("Generates deterministic rosters across months without silently hiding unresolved constraints", () => {
    const seed = buildSeedDataset();
    const jan = generateMonthlyRoster({
      year: 2027,
      month: 1,
      employees: seed.employees,
      brands: seed.brands,
      processes: seed.processes,
      brand_processes: seed.brand_processes,
      working_rules: seed.working_rules,
      employee_skills: seed.employee_skills,
      employee_assignments: seed.employee_assignments,
      employee_availability: seed.employee_availability,
      leave_requests: seed.leave_requests,
      public_holidays: seed.public_holidays,
    });
    expect(jan.entries.length).toBe(32 * 31);
    expect(jan.validation.coverage_score).toBeGreaterThan(95);
    expect(jan.period.is_valid).toBe(jan.validation.hard_conflict_count === 0);
  });
});
