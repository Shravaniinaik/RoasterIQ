import { NextResponse } from "next/server";
import { z } from "zod";
import { appendAuditLog, loadWorkspaceDataset, mutateDataset } from "@/lib/db/store";
import { generateMonthlyRoster } from "@/lib/scheduling/generator";
import { validateRosterPeriod } from "@/lib/scheduling/validator";
import { safeUUID } from "@/lib/utils";

const RosterActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("generate"),
    year: z.number().int().min(2024).max(2035),
    month: z.number().int().min(1).max(12),
    name: z.string().max(120).optional(),
  }),
  z.object({
    action: z.literal("update_entry"),
    roster_period_id: z.string().uuid(),
    employee_id: z.string().uuid(),
    roster_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    day_status: z.enum([
      "working",
      "weekly_off",
      "leave",
      "comp_off",
      "holiday",
      "not_required",
    ]),
    notes: z.string().max(300).default(""),
    assignments: z
      .array(
        z.object({
          brand_id: z.string().uuid(),
          process_id: z.string().uuid(),
          shift_window: z.enum(["full_day", "morning", "evening"]).default("full_day"),
          workload_units: z.number().int().min(5).max(150).optional(),
          is_backup_fill: z.boolean().default(false),
        })
      )
      .default([]),
  }),
  z.object({
    action: z.literal("publish"),
    roster_period_id: z.string().uuid(),
    published_by: z.string().default("Operations Manager"),
  }),
  z.object({
    action: z.literal("revalidate"),
    roster_period_id: z.string().uuid(),
  }),
]);

export async function POST(req: Request) {
  try {
    const body = RosterActionSchema.parse(await req.json());
    const { dataset } = await loadWorkspaceDataset();

    if (body.action === "generate") {
      const existingSameMonth = dataset.roster_periods.filter(
        (p) => p.year === body.year && p.month === body.month
      );
      const maxVersion = existingSameMonth.reduce(
        (m, p) => Math.max(m, p.version),
        0
      );
      const existingDraft = existingSameMonth.find(
        (p) => p.status === "draft" || p.status === "validated"
      );

      // Never overwrite a published roster; if an unpublished draft exists, replace that draft, otherwise bump version
      const targetVersion = existingDraft ? existingDraft.version : maxVersion + 1;

      const generated = generateMonthlyRoster({
        year: body.year,
        month: body.month,
        version: targetVersion,
        name: body.name,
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
      });

      await mutateDataset(async (ctx) => {
        if (ctx.mode === "local") {
          if (existingDraft) {
            ctx.db.roster_periods = ctx.db.roster_periods.filter(
              (p) => p.id !== existingDraft.id
            );
            ctx.db.roster_entries = ctx.db.roster_entries.filter(
              (e) => e.roster_period_id !== existingDraft.id
            );
            ctx.db.roster_assignments = ctx.db.roster_assignments.filter(
              (a) => a.roster_period_id !== existingDraft.id
            );
          }
          ctx.db.roster_periods.unshift(generated.period);
          ctx.db.roster_entries.push(...generated.entries);
          ctx.db.roster_assignments.push(...generated.assignments);
        } else {
          if (existingDraft) {
            await ctx.client.from("roster_periods").delete().eq("id", existingDraft.id);
          }
          const { error: pErr } = await ctx.client
            .from("roster_periods")
            .insert(generated.period);
          if (pErr) throw new Error(pErr.message);

          const chunkInsert = async (table: string, rows: unknown[]) => {
            for (let i = 0; i < rows.length; i += 250) {
              const { error } = await ctx.client
                .from(table)
                .insert(rows.slice(i, i + 250));
              if (error) throw new Error(`${table} insert failed: ${error.message}`);
            }
          };
          await chunkInsert("roster_entries", generated.entries);
          await chunkInsert("roster_assignments", generated.assignments);
        }

        await appendAuditLog(ctx, {
          entity_type: "roster_period",
          entity_id: generated.period.id,
          action: "generated",
          actor: "operations_manager",
          details: {
            year: body.year,
            month: body.month,
            version: targetVersion,
            coverage_score: generated.validation.coverage_score,
            hard_conflicts: generated.validation.hard_conflict_count,
          },
        });
      });

      return NextResponse.json({
        ok: true,
        period: generated.period,
        validation: generated.validation,
      });
    }

    if (body.action === "update_entry") {
      const period = dataset.roster_periods.find((p) => p.id === body.roster_period_id);
      if (!period) throw new Error("Roster period not found.");
      if (period.status === "published") {
        throw new Error(
          "Published rosters are immutable for audit compliance. Generate a new draft version or use the What-If Simulator to modify."
        );
      }

      const now = new Date().toISOString();
      const procMap = new Map(dataset.processes.map((p) => [p.id, p]));
      const bpMap = new Map(
        dataset.brand_processes.map((bp) => [`${bp.brand_id}::${bp.process_id}`, bp])
      );

      const updatedValidation = await mutateDataset(async (ctx) => {
        let entry = dataset.roster_entries.find(
          (e) =>
            e.roster_period_id === body.roster_period_id &&
            e.employee_id === body.employee_id &&
            e.roster_date === body.roster_date
        );

        const entryId = entry?.id ?? safeUUID();
        const newAssignments =
          body.day_status === "working"
            ? body.assignments.map((a) => {
                const bp = bpMap.get(`${a.brand_id}::${a.process_id}`);
                const proc = procMap.get(a.process_id);
                const units =
                  a.workload_units ?? bp?.workload_weight ?? proc?.default_workload_weight ?? 35;
                return {
                  id: safeUUID(),
                  roster_entry_id: entryId,
                  roster_period_id: body.roster_period_id,
                  employee_id: body.employee_id,
                  roster_date: body.roster_date,
                  brand_id: a.brand_id,
                  process_id: a.process_id,
                  shift_window: a.shift_window,
                  workload_units: units,
                  is_backup_fill: a.is_backup_fill,
                  created_at: now,
                };
              })
            : [];
        const totalWorkload = newAssignments.reduce((s, a) => s + a.workload_units, 0);

        if (ctx.mode === "local") {
          const targetEntry = ctx.db.roster_entries.find((e) => e.id === entryId);
          if (targetEntry) {
            targetEntry.day_status = body.day_status;
            targetEntry.total_workload = totalWorkload;
            targetEntry.is_manual_override = true;
            targetEntry.notes = body.notes;
            targetEntry.updated_at = now;
          } else {
            entry = {
              id: entryId,
              roster_period_id: body.roster_period_id,
              employee_id: body.employee_id,
              roster_date: body.roster_date,
              day_status: body.day_status,
              total_workload: totalWorkload,
              is_manual_override: true,
              notes: body.notes,
              created_at: now,
              updated_at: now,
            };
            ctx.db.roster_entries.push(entry);
          }

          ctx.db.roster_assignments = ctx.db.roster_assignments.filter(
            (ra) => ra.roster_entry_id !== entryId
          );
          ctx.db.roster_assignments.push(...newAssignments);

          const pEntries = ctx.db.roster_entries.filter(
            (e) => e.roster_period_id === body.roster_period_id
          );
          const pAssigns = ctx.db.roster_assignments.filter(
            (a) => a.roster_period_id === body.roster_period_id
          );
          const validation = validateRosterPeriod({
            year: period.year,
            month: period.month,
            employees: ctx.db.employees,
            brands: ctx.db.brands,
            processes: ctx.db.processes,
            brand_processes: ctx.db.brand_processes,
            working_rules: ctx.db.working_rules,
            employee_skills: ctx.db.employee_skills,
            employee_assignments: ctx.db.employee_assignments,
            employee_availability: ctx.db.employee_availability,
            leave_requests: ctx.db.leave_requests,
            public_holidays: ctx.db.public_holidays,
            roster_entries: pEntries,
            roster_assignments: pAssigns,
          });

          const targetPeriod = ctx.db.roster_periods.find(
            (p) => p.id === body.roster_period_id
          )!;
          targetPeriod.is_valid = validation.is_valid;
          targetPeriod.coverage_score = validation.coverage_score;
          targetPeriod.hard_conflict_count = validation.hard_conflict_count;
          targetPeriod.soft_conflict_count = validation.soft_conflict_count;
          targetPeriod.validation_summary = validation;
          targetPeriod.status = validation.is_valid ? "validated" : "draft";
          targetPeriod.updated_at = now;

          await appendAuditLog(ctx, {
            entity_type: "roster_entry",
            entity_id: entryId,
            action: "manual_edit",
            actor: "operations_manager",
            details: {
              employee_id: body.employee_id,
              date: body.roster_date,
              day_status: body.day_status,
            },
          });
          return validation;
        } else {
          await ctx.client.from("roster_entries").upsert(
            {
              id: entryId,
              roster_period_id: body.roster_period_id,
              employee_id: body.employee_id,
              roster_date: body.roster_date,
              day_status: body.day_status,
              total_workload: totalWorkload,
              is_manual_override: true,
              notes: body.notes,
              updated_at: now,
            },
            { onConflict: "id" }
          );
          await ctx.client
            .from("roster_assignments")
            .delete()
            .eq("roster_entry_id", entryId);
          if (newAssignments.length > 0) {
            await ctx.client.from("roster_assignments").insert(newAssignments);
          }

          const { dataset: refreshed } = await loadWorkspaceDataset();
          const pEntries = refreshed.roster_entries.filter(
            (e) => e.roster_period_id === body.roster_period_id
          );
          const pAssigns = refreshed.roster_assignments.filter(
            (a) => a.roster_period_id === body.roster_period_id
          );
          const validation = validateRosterPeriod({
            year: period.year,
            month: period.month,
            employees: refreshed.employees,
            brands: refreshed.brands,
            processes: refreshed.processes,
            brand_processes: refreshed.brand_processes,
            working_rules: refreshed.working_rules,
            employee_skills: refreshed.employee_skills,
            employee_assignments: refreshed.employee_assignments,
            employee_availability: refreshed.employee_availability,
            leave_requests: refreshed.leave_requests,
            public_holidays: refreshed.public_holidays,
            roster_entries: pEntries,
            roster_assignments: pAssigns,
          });
          await ctx.client
            .from("roster_periods")
            .update({
              is_valid: validation.is_valid,
              coverage_score: validation.coverage_score,
              hard_conflict_count: validation.hard_conflict_count,
              soft_conflict_count: validation.soft_conflict_count,
              validation_summary: validation,
              status: validation.is_valid ? "validated" : "draft",
              updated_at: now,
            })
            .eq("id", body.roster_period_id);
          return validation;
        }
      });

      return NextResponse.json({ ok: true, validation: updatedValidation });
    }

    // publish or revalidate
    const period = dataset.roster_periods.find((p) => p.id === body.roster_period_id);
    if (!period) throw new Error("Roster period not found.");

    const pEntries = dataset.roster_entries.filter(
      (e) => e.roster_period_id === period.id
    );
    const pAssigns = dataset.roster_assignments.filter(
      (a) => a.roster_period_id === period.id
    );

    const validation = validateRosterPeriod({
      year: period.year,
      month: period.month,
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
      roster_entries: pEntries,
      roster_assignments: pAssigns,
    });

    if (body.action === "publish" && !validation.is_valid) {
      return NextResponse.json(
        {
          ok: false,
          error: `Cannot publish roster: ${validation.hard_conflict_count} hard scheduling conflict(s) must be resolved first.`,
          validation,
        },
        { status: 422 }
      );
    }

    const now = new Date().toISOString();
    await mutateDataset(async (ctx) => {
      const nextStatus =
        body.action === "publish"
          ? "published"
          : validation.is_valid
            ? "validated"
            : "draft";

      if (ctx.mode === "local") {
        if (body.action === "publish") {
          for (const p of ctx.db.roster_periods) {
            if (
              p.year === period.year &&
              p.month === period.month &&
              p.id !== period.id &&
              p.status === "published"
            ) {
              p.status = "archived";
              p.updated_at = now;
            }
          }
        }
        const target = ctx.db.roster_periods.find((p) => p.id === period.id)!;
        target.is_valid = validation.is_valid;
        target.coverage_score = validation.coverage_score;
        target.hard_conflict_count = validation.hard_conflict_count;
        target.soft_conflict_count = validation.soft_conflict_count;
        target.validation_summary = validation;
        target.status = nextStatus;
        if (body.action === "publish") {
          target.published_at = now;
          target.published_by = body.published_by;
        }
        target.updated_at = now;
      } else {
        if (body.action === "publish") {
          await ctx.client
            .from("roster_periods")
            .update({ status: "archived", updated_at: now })
            .eq("year", period.year)
            .eq("month", period.month)
            .eq("status", "published")
            .neq("id", period.id);
        }
        await ctx.client
          .from("roster_periods")
          .update({
            is_valid: validation.is_valid,
            coverage_score: validation.coverage_score,
            hard_conflict_count: validation.hard_conflict_count,
            soft_conflict_count: validation.soft_conflict_count,
            validation_summary: validation,
            status: nextStatus,
            ...(body.action === "publish"
              ? { published_at: now, published_by: body.published_by }
              : {}),
            updated_at: now,
          })
          .eq("id", period.id);
      }

      await appendAuditLog(ctx, {
        entity_type: "roster_period",
        entity_id: period.id,
        action: body.action,
        actor: "operations_manager",
        details: { is_valid: validation.is_valid, coverage_score: validation.coverage_score },
      });
    });

    return NextResponse.json({ ok: true, validation });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Roster operation failed" },
      { status: 400 }
    );
  }
}
