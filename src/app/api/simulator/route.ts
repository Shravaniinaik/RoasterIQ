import { NextResponse } from "next/server";
import { z } from "zod";
import { appendAuditLog, loadWorkspaceDataset, mutateDataset } from "@/lib/db/store";
import { runSimulation } from "@/lib/scheduling/simulator";
import { formatMonthYear, safeUUID } from "@/lib/utils";

const ChangeSchema = z.object({
  change_type: z.enum([
    "employee_leave",
    "employee_unavailable",
    "weekly_off_change",
    "new_brand_requirement",
    "increase_min_staff",
    "reassign_employee",
  ]),
  employee_id: z.string().uuid().optional(),
  start_date: z.string().optional(),
  end_date: z.string().optional(),
  new_weekly_off_date: z.string().optional(),
  old_weekly_off_date: z.string().optional(),
  brand_id: z.string().uuid().optional(),
  process_id: z.string().uuid().optional(),
  rule_type: z
    .enum([
      "365_days",
      "daily_except_holidays",
      "sundays_and_holidays_off",
      "mon_to_fri",
      "custom",
    ])
    .optional(),
  min_daily_staff: z.number().int().min(1).max(20).optional(),
  target_employee_id: z.string().uuid().optional(),
  date: z.string().optional(),
});

const SimulatorActionSchema = z.object({
  action: z.enum(["simulate", "apply", "discard"]),
  roster_period_id: z.string().uuid(),
  scenario_id: z.string().uuid().optional(),
  scenario_name: z.string().max(120).default("What-If Continuity Scenario"),
  changes: z.array(ChangeSchema).default([]),
  accepted_replacements: z
    .array(
      z.object({
        date: z.string(),
        brand_id: z.string().uuid(),
        process_id: z.string().uuid(),
        employee_id: z.string().uuid(),
      })
    )
    .default([]),
});

export async function POST(req: Request) {
  try {
    const body = SimulatorActionSchema.parse(await req.json());
    const { dataset } = await loadWorkspaceDataset();
    const basePeriod = dataset.roster_periods.find(
      (p) => p.id === body.roster_period_id
    );
    if (!basePeriod) throw new Error("Base roster period not found.");

    if (body.action === "discard") {
      const now = new Date().toISOString();
      if (body.scenario_id) {
        await mutateDataset(async (ctx) => {
          if (ctx.mode === "local") {
            const sc = ctx.db.simulation_scenarios.find(
              (s) => s.id === body.scenario_id
            );
            if (sc) {
              sc.status = "discarded";
              sc.updated_at = now;
            }
          } else {
            await ctx.client
              .from("simulation_scenarios")
              .update({ status: "discarded", updated_at: now })
              .eq("id", body.scenario_id);
          }
        });
      }
      return NextResponse.json({ ok: true, discarded: true });
    }

    const baseEntries = dataset.roster_entries.filter(
      (e) => e.roster_period_id === basePeriod.id
    );
    const baseAssigns = dataset.roster_assignments.filter(
      (a) => a.roster_period_id === basePeriod.id
    );

    const simResult = runSimulation({
      period: basePeriod,
      pods: dataset.pods,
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
      roster_entries: baseEntries,
      roster_assignments: baseAssigns,
      changes: body.changes,
      accepted_replacements: body.accepted_replacements,
    });

    const now = new Date().toISOString();
    const scenarioId = body.scenario_id ?? safeUUID();

    if (body.action === "simulate") {
      await mutateDataset(async (ctx) => {
        const scenarioRow = {
          id: scenarioId,
          base_roster_period_id: basePeriod.id,
          name: body.scenario_name,
          description: `${body.changes.length} simulated change(s)`,
          status: "draft" as const,
          impact_summary: {
            coverage_before: simResult.original_summary.coverage_score,
            coverage_after: simResult.simulated_summary.coverage_score,
            hard_conflicts_after: simResult.simulated_summary.hard_conflict_count,
          },
          created_at: now,
          updated_at: now,
        };
        const changeRows = body.changes.map((ch) => ({
          id: safeUUID(),
          scenario_id: scenarioId,
          change_type: ch.change_type,
          payload: ch,
          created_at: now,
        }));

        if (ctx.mode === "local") {
          ctx.db.simulation_scenarios = ctx.db.simulation_scenarios.filter(
            (s) => s.id !== scenarioId
          );
          ctx.db.simulation_scenarios.unshift(scenarioRow);
          ctx.db.simulation_changes = ctx.db.simulation_changes.filter(
            (c) => c.scenario_id !== scenarioId
          );
          ctx.db.simulation_changes.push(...changeRows);
        } else {
          await ctx.client
            .from("simulation_scenarios")
            .upsert(scenarioRow, { onConflict: "id" });
          await ctx.client
            .from("simulation_changes")
            .delete()
            .eq("scenario_id", scenarioId);
          if (changeRows.length > 0) {
            await ctx.client.from("simulation_changes").insert(changeRows);
          }
        }
      });

      return NextResponse.json({
        ok: true,
        scenario_id: scenarioId,
        simulation: simResult,
      });
    }

    // action === "apply"
    // Require full validation check before applying if hard conflicts exist
    if (!simResult.simulated_summary.is_valid) {
      return NextResponse.json(
        {
          ok: false,
          error: `Cannot apply scenario cleanly: ${simResult.simulated_summary.hard_conflict_count} unresolved hard conflict(s) remain. Accept eligible backups or adjust staffing first.`,
          simulation: simResult,
        },
        { status: 422 }
      );
    }

    // Apply simulated entries/assignments to base draft (or create a new draft version if base is published)
    const targetPeriodId =
      basePeriod.status === "published" ? safeUUID() : basePeriod.id;
    const isNewVersion = basePeriod.status === "published";

    const nextVersion = isNewVersion
      ? dataset.roster_periods
          .filter((p) => p.year === basePeriod.year && p.month === basePeriod.month)
          .reduce((m, p) => Math.max(m, p.version), 0) + 1
      : basePeriod.version;

    const entryIdMap = new Map<string, string>();
    const persistedEntries = simResult.simulated_entries.map((e) => {
      const nextId = isNewVersion ? safeUUID() : e.id;
      entryIdMap.set(e.id, nextId);
      return {
        ...e,
        id: nextId,
        roster_period_id: targetPeriodId,
        updated_at: now,
      };
    });

    const persistedAssigns = simResult.simulated_assignments.map((a) => ({
      ...a,
      id: isNewVersion ? safeUUID() : a.id,
      roster_entry_id: entryIdMap.get(a.roster_entry_id) ?? a.roster_entry_id,
      roster_period_id: targetPeriodId,
    }));

    await mutateDataset(async (ctx) => {
      if (ctx.mode === "local") {
        if (isNewVersion) {
          ctx.db.roster_periods.unshift({
            ...basePeriod,
            id: targetPeriodId,
            version: nextVersion,
            name: `${formatMonthYear(basePeriod.year, basePeriod.month)} (Sim v${nextVersion})`,
            status: "validated",
            is_valid: true,
            coverage_score: simResult.simulated_summary.coverage_score,
            hard_conflict_count: 0,
            soft_conflict_count: simResult.simulated_summary.soft_conflict_count,
            validation_summary: simResult.simulated_summary,
            published_at: null,
            published_by: null,
            created_at: now,
            updated_at: now,
          });
        } else {
          const p = ctx.db.roster_periods.find((rp) => rp.id === targetPeriodId)!;
          p.status = "validated";
          p.is_valid = true;
          p.coverage_score = simResult.simulated_summary.coverage_score;
          p.hard_conflict_count = 0;
          p.soft_conflict_count = simResult.simulated_summary.soft_conflict_count;
          p.validation_summary = simResult.simulated_summary;
          p.updated_at = now;
          ctx.db.roster_entries = ctx.db.roster_entries.filter(
            (e) => e.roster_period_id !== targetPeriodId
          );
          ctx.db.roster_assignments = ctx.db.roster_assignments.filter(
            (a) => a.roster_period_id !== targetPeriodId
          );
        }
        ctx.db.roster_entries.push(...persistedEntries);
        ctx.db.roster_assignments.push(...persistedAssigns);

        const sc = ctx.db.simulation_scenarios.find((s) => s.id === scenarioId);
        if (sc) {
          sc.status = "applied";
          sc.updated_at = now;
        }
      } else {
        if (isNewVersion) {
          await ctx.client.from("roster_periods").insert({
            ...basePeriod,
            id: targetPeriodId,
            version: nextVersion,
            name: `${formatMonthYear(basePeriod.year, basePeriod.month)} (Sim v${nextVersion})`,
            status: "validated",
            is_valid: true,
            coverage_score: simResult.simulated_summary.coverage_score,
            hard_conflict_count: 0,
            soft_conflict_count: simResult.simulated_summary.soft_conflict_count,
            validation_summary: simResult.simulated_summary,
            published_at: null,
            published_by: null,
            created_at: now,
            updated_at: now,
          });
        } else {
          await ctx.client
            .from("roster_periods")
            .update({
              status: "validated",
              is_valid: true,
              coverage_score: simResult.simulated_summary.coverage_score,
              hard_conflict_count: 0,
              soft_conflict_count: simResult.simulated_summary.soft_conflict_count,
              validation_summary: simResult.simulated_summary,
              updated_at: now,
            })
            .eq("id", targetPeriodId);
          await ctx.client
            .from("roster_entries")
            .delete()
            .eq("roster_period_id", targetPeriodId);
        }

        for (let i = 0; i < persistedEntries.length; i += 250) {
          await ctx.client
            .from("roster_entries")
            .insert(persistedEntries.slice(i, i + 250));
        }
        for (let i = 0; i < persistedAssigns.length; i += 250) {
          await ctx.client
            .from("roster_assignments")
            .insert(persistedAssigns.slice(i, i + 250));
        }

        await ctx.client
          .from("simulation_scenarios")
          .update({ status: "applied", updated_at: now })
          .eq("id", scenarioId);
      }

      await appendAuditLog(ctx, {
        entity_type: "simulation_scenario",
        entity_id: scenarioId,
        action: "applied",
        actor: "operations_manager",
        details: {
          target_period_id: targetPeriodId,
          replacements_applied: body.accepted_replacements.length,
        },
      });
    });

    return NextResponse.json({
      ok: true,
      applied_period_id: targetPeriodId,
      simulation: simResult,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Simulation failed" },
      { status: 400 }
    );
  }
}
