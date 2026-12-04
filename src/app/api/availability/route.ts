import { NextResponse } from "next/server";
import { z } from "zod";
import { appendAuditLog, loadWorkspaceDataset, mutateDataset } from "@/lib/db/store";
import { validateRosterPeriod } from "@/lib/scheduling/validator";
import { isDateInRange, safeUUID } from "@/lib/utils";
import type { LeaveRequest, WorkspaceDataset } from "@/lib/types";

const ActionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("leave_create"),
    employee_id: z.string().uuid(),
    leave_type: z.enum(["planned_leave", "sick_leave", "comp_off", "emergency_leave"]),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    status: z.enum(["pending", "approved"]).default("pending"),
    reason: z.string().max(400).default(""),
  }),
  z.object({
    kind: z.literal("leave_review"),
    id: z.string().uuid(),
    status: z.enum(["approved", "rejected", "cancelled"]),
    reviewed_by: z.string().default("Operations Manager"),
  }),
  z.object({
    kind: z.literal("availability_upsert"),
    employee_id: z.string().uuid(),
    availability_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    availability_type: z.enum([
      "available",
      "unavailable",
      "weekly_off_override",
      "comp_off",
      "holiday_work_approved",
    ]),
    reason: z.string().max(400).default(""),
  }),
  z.object({
    kind: z.literal("holiday_create"),
    holiday_calendar_id: z.string().uuid().nullable().default(null),
    holiday_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    name: z.string().trim().min(2).max(120),
    is_optional: z.boolean().default(false),
  }),
  z.object({
    kind: z.literal("calendar_create"),
    code: z.string().trim().min(2).max(24),
    name: z.string().trim().min(2).max(120),
    region: z.string().trim().min(2).max(80),
    description: z.string().max(400).default(""),
  }),
]);

async function revalidateAffectedPeriods(dataset: WorkspaceDataset) {
  const impactedPeriods: Array<{
    period_id: string;
    name: string;
    hard_conflicts: number;
    coverage_score: number;
  }> = [];

  for (const period of dataset.roster_periods) {
    if (period.status === "archived") continue;
    const pEntries = dataset.roster_entries.filter((e) => e.roster_period_id === period.id);
    const pAssigns = dataset.roster_assignments.filter((a) => a.roster_period_id === period.id);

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

    period.is_valid = validation.is_valid;
    period.coverage_score = validation.coverage_score;
    period.hard_conflict_count = validation.hard_conflict_count;
    period.soft_conflict_count = validation.soft_conflict_count;
    period.validation_summary = validation;
    if (period.status === "validated" && !validation.is_valid) {
      period.status = "draft";
    }
    period.updated_at = new Date().toISOString();

    impactedPeriods.push({
      period_id: period.id,
      name: period.name,
      hard_conflicts: validation.hard_conflict_count,
      coverage_score: validation.coverage_score,
    });
  }

  return impactedPeriods;
}

export async function POST(req: Request) {
  try {
    const body = ActionSchema.parse(await req.json());
    const now = new Date().toISOString();

    const result = await mutateDataset(async (ctx) => {
      if (body.kind === "leave_create") {
        if (body.end_date < body.start_date) {
          throw new Error("End date must be on or after start date.");
        }
        const row: LeaveRequest = {
          id: safeUUID(),
          employee_id: body.employee_id,
          leave_type: body.leave_type,
          start_date: body.start_date,
          end_date: body.end_date,
          status: body.status,
          reason: body.reason,
          reviewed_by: body.status === "approved" ? "Operations Manager" : null,
          reviewed_at: body.status === "approved" ? now : null,
          created_at: now,
          updated_at: now,
        };
        if (ctx.mode === "local") {
          ctx.db.leave_requests.unshift(row);
          // If immediately approved, sync draft roster entries for overlapping dates
          if (row.status === "approved") {
            for (const entry of ctx.db.roster_entries) {
              if (
                entry.employee_id === row.employee_id &&
                isDateInRange(entry.roster_date, row.start_date, row.end_date)
              ) {
                const parent = ctx.db.roster_periods.find(
                  (p) => p.id === entry.roster_period_id
                );
                if (parent && parent.status !== "published" && parent.status !== "archived") {
                  entry.day_status = row.leave_type === "comp_off" ? "comp_off" : "leave";
                  entry.total_workload = 0;
                  entry.notes = `Approved ${row.leave_type.replace("_", " ")}`;
                  ctx.db.roster_assignments = ctx.db.roster_assignments.filter(
                    (ra) => ra.roster_entry_id !== entry.id
                  );
                }
              }
            }
          }
          const impact = await revalidateAffectedPeriods(ctx.db);
          await appendAuditLog(ctx, {
            entity_type: "leave_request",
            entity_id: row.id,
            action: "created",
            actor: "operations_manager",
            details: { employee_id: row.employee_id, status: row.status },
          });
          return { record: row, impact };
        } else {
          const { error } = await ctx.client.from("leave_requests").insert(row);
          if (error) throw new Error(error.message);
          await appendAuditLog(ctx, {
            entity_type: "leave_request",
            entity_id: row.id,
            action: "created",
            actor: "operations_manager",
            details: { employee_id: row.employee_id, status: row.status },
          });
          return { record: row, impact: [] };
        }
      }

      if (body.kind === "leave_review") {
        if (ctx.mode === "local") {
          const lr = ctx.db.leave_requests.find((l) => l.id === body.id);
          if (!lr) throw new Error("Leave request not found");
          lr.status = body.status;
          lr.reviewed_by = body.reviewed_by;
          lr.reviewed_at = now;
          lr.updated_at = now;

          if (body.status === "approved") {
            for (const entry of ctx.db.roster_entries) {
              if (
                entry.employee_id === lr.employee_id &&
                isDateInRange(entry.roster_date, lr.start_date, lr.end_date)
              ) {
                const parent = ctx.db.roster_periods.find(
                  (p) => p.id === entry.roster_period_id
                );
                if (parent && parent.status !== "published" && parent.status !== "archived") {
                  entry.day_status = lr.leave_type === "comp_off" ? "comp_off" : "leave";
                  entry.total_workload = 0;
                  entry.notes = `Approved ${lr.leave_type.replace("_", " ")}`;
                  ctx.db.roster_assignments = ctx.db.roster_assignments.filter(
                    (ra) => ra.roster_entry_id !== entry.id
                  );
                }
              }
            }
          }
          const impact = await revalidateAffectedPeriods(ctx.db);
          await appendAuditLog(ctx, {
            entity_type: "leave_request",
            entity_id: lr.id,
            action: body.status,
            actor: body.reviewed_by,
            details: { start_date: lr.start_date, end_date: lr.end_date },
          });
          return { record: lr, impact };
        } else {
          const { data: lrRaw, error } = await ctx.client
            .from("leave_requests")
            .update({
              status: body.status,
              reviewed_by: body.reviewed_by,
              reviewed_at: now,
              updated_at: now,
            })
            .eq("id", body.id)
            .select("*")
            .single();
          if (error) throw new Error(error.message);
          const lr = lrRaw as LeaveRequest;

          if (body.status === "approved") {
            // Update draft roster entries in Supabase
            const { data: draftPeriods } = await ctx.client
              .from("roster_periods")
              .select("id")
              .in("status", ["draft", "validated"]);
            const draftIds = (draftPeriods ?? []).map((p: { id: string }) => p.id);
            if (draftIds.length > 0) {
              const { data: entries } = await ctx.client
                .from("roster_entries")
                .select("id")
                .in("roster_period_id", draftIds)
                .eq("employee_id", lr.employee_id)
                .gte("roster_date", lr.start_date)
                .lte("roster_date", lr.end_date);
              const entryIds = (entries ?? []).map((e: { id: string }) => e.id);
              if (entryIds.length > 0) {
                await ctx.client
                  .from("roster_assignments")
                  .delete()
                  .in("roster_entry_id", entryIds);
                await ctx.client
                  .from("roster_entries")
                  .update({
                    day_status: lr.leave_type === "comp_off" ? "comp_off" : "leave",
                    total_workload: 0,
                    notes: `Approved ${lr.leave_type.replace("_", " ")}`,
                    updated_at: now,
                  })
                  .in("id", entryIds);
              }
            }
          }
          await appendAuditLog(ctx, {
            entity_type: "leave_request",
            entity_id: body.id,
            action: body.status,
            actor: body.reviewed_by,
            details: {},
          });
          return { record: lr, impact: [] };
        }
      }

      if (body.kind === "availability_upsert") {
        const row = {
          id: safeUUID(),
          employee_id: body.employee_id,
          availability_date: body.availability_date,
          availability_type: body.availability_type,
          reason: body.reason,
          created_at: now,
          updated_at: now,
        };
        if (ctx.mode === "local") {
          ctx.db.employee_availability = ctx.db.employee_availability.filter(
            (a) =>
              !(
                a.employee_id === body.employee_id &&
                a.availability_date === body.availability_date
              )
          );
          ctx.db.employee_availability.push(row);
          const impact = await revalidateAffectedPeriods(ctx.db);
          return { record: row, impact };
        } else {
          const { data, error } = await ctx.client
            .from("employee_availability")
            .upsert(row, { onConflict: "employee_id,availability_date" })
            .select("*")
            .single();
          if (error) throw new Error(error.message);
          return { record: data, impact: [] };
        }
      }

      if (body.kind === "holiday_create") {
        const row = {
          id: safeUUID(),
          holiday_calendar_id: body.holiday_calendar_id,
          holiday_date: body.holiday_date,
          name: body.name,
          is_optional: body.is_optional,
          created_at: now,
        };
        if (ctx.mode === "local") {
          ctx.db.public_holidays.push(row);
          const impact = await revalidateAffectedPeriods(ctx.db);
          return { record: row, impact };
        } else {
          const { data, error } = await ctx.client
            .from("public_holidays")
            .insert(row)
            .select("*")
            .single();
          if (error) throw new Error(error.message);
          return { record: data, impact: [] };
        }
      }

      // calendar_create
      const row = {
        id: safeUUID(),
        code: body.code.toUpperCase(),
        name: body.name,
        region: body.region,
        description: body.description,
        created_at: now,
        updated_at: now,
      };
      if (ctx.mode === "local") {
        ctx.db.holiday_calendars.push(row);
      } else {
        const { error } = await ctx.client.from("holiday_calendars").insert(row);
        if (error) throw new Error(error.message);
      }
      return { record: row, impact: [] };
    });

    // For remote DB modes (Supabase / Neon Postgres), re-run validation on periods so DB validation_summary stays fresh
    if (result.impact.length === 0) {
      const { mode, dataset } = await loadWorkspaceDataset();
      if (mode !== "local") {
        const freshImpact = await revalidateAffectedPeriods(dataset);
        await mutateDataset(async (ctx) => {
          if (ctx.mode === "local") return;
          for (const p of dataset.roster_periods) {
            await ctx.client
              .from("roster_periods")
              .update({
                is_valid: p.is_valid,
                coverage_score: p.coverage_score,
                hard_conflict_count: p.hard_conflict_count,
                soft_conflict_count: p.soft_conflict_count,
                validation_summary: p.validation_summary,
                status: p.status,
                updated_at: p.updated_at,
              })
              .eq("id", p.id);
          }
        });
        result.impact = freshImpact;
      }
    }

    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Availability update failed" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const kind = searchParams.get("kind");
    const id = z.string().uuid().parse(searchParams.get("id"));

    await mutateDataset(async (ctx) => {
      if (kind === "holiday") {
        if (ctx.mode === "local") {
          ctx.db.public_holidays = ctx.db.public_holidays.filter((h) => h.id !== id);
        } else {
          const { error } = await ctx.client.from("public_holidays").delete().eq("id", id);
          if (error) throw new Error(error.message);
        }
      } else if (kind === "availability") {
        if (ctx.mode === "local") {
          ctx.db.employee_availability = ctx.db.employee_availability.filter(
            (a) => a.id !== id
          );
        } else {
          const { error } = await ctx.client
            .from("employee_availability")
            .delete()
            .eq("id", id);
          if (error) throw new Error(error.message);
        }
      } else {
        throw new Error("Unsupported delete kind");
      }
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Delete failed" },
      { status: 400 }
    );
  }
}
