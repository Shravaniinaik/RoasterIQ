import { NextResponse } from "next/server";
import { z } from "zod";
import { appendAuditLog, mutateDataset } from "@/lib/db/store";
import { safeUUID } from "@/lib/utils";

const WorkingRuleInput = z.object({
  process_id: z.string().uuid().nullable().default(null),
  rule_type: z.enum([
    "365_days",
    "daily_except_holidays",
    "sundays_and_holidays_off",
    "mon_to_fri",
    "custom",
  ]),
  operating_days: z.array(z.number().int().min(0).max(6)).min(1),
  observe_public_holidays: z.boolean(),
  min_staff_weekday: z.number().int().min(0).max(20).default(1),
  min_staff_saturday: z.number().int().min(0).max(20).default(1),
  min_staff_sunday: z.number().int().min(0).max(20).default(1),
  day_specific_min_staff: z.record(z.string(), z.number().int().min(0)).default({}),
  shift_window: z.enum(["full_day", "morning", "evening"]).default("full_day"),
});

const BrandProcessInput = z.object({
  process_id: z.string().uuid(),
  is_active: z.boolean().default(true),
  min_daily_staff: z.number().int().min(0).max(20).default(1),
  workload_weight: z.number().int().min(5).max(150).nullable().optional(),
});

const AssignmentInput = z.object({
  employee_id: z.string().uuid(),
  process_id: z.string().uuid(),
  assignment_role: z.enum(["dedicated", "primary", "shared", "backup"]).default("primary"),
  shift_window: z.enum(["full_day", "morning", "evening"]).default("full_day"),
  allocation_percent: z.number().int().min(5).max(150).nullable().optional(),
});

const CreateBrandSchema = z.object({
  code: z.string().trim().min(2).max(24),
  name: z.string().trim().min(2).max(120),
  pod_id: z.string().uuid(),
  holiday_calendar_id: z.string().uuid().nullable().optional(),
  tier: z.enum(["standard", "priority", "enterprise"]).default("standard"),
  notes: z.string().max(500).default(""),
  brand_processes: z.array(BrandProcessInput).default([]),
  working_rules: z.array(WorkingRuleInput).default([]),
  assignments: z.array(AssignmentInput).default([]),
});

const UpdateBrandSchema = CreateBrandSchema.partial().extend({
  id: z.string().uuid(),
  is_active: z.boolean().optional(),
});

export async function POST(req: Request) {
  try {
    const body = CreateBrandSchema.parse(await req.json());
    const now = new Date().toISOString();
    const id = safeUUID();

    const created = await mutateDataset(async (ctx) => {
      const brand = {
        id,
        code: body.code.toUpperCase(),
        name: body.name,
        pod_id: body.pod_id,
        holiday_calendar_id: body.holiday_calendar_id ?? null,
        tier: body.tier,
        is_active: true,
        notes: body.notes,
        created_at: now,
        updated_at: now,
      };
      const bps = body.brand_processes.map((bp) => ({
        id: safeUUID(),
        brand_id: id,
        process_id: bp.process_id,
        is_active: bp.is_active,
        min_daily_staff: bp.min_daily_staff,
        workload_weight: bp.workload_weight ?? null,
        created_at: now,
        updated_at: now,
      }));
      const rules = body.working_rules.map((r) => ({
        id: safeUUID(),
        brand_id: id,
        process_id: r.process_id,
        rule_type: r.rule_type,
        operating_days: r.operating_days,
        observe_public_holidays: r.observe_public_holidays,
        min_staff_weekday: r.min_staff_weekday,
        min_staff_saturday: r.min_staff_saturday,
        min_staff_sunday: r.min_staff_sunday,
        day_specific_min_staff: r.day_specific_min_staff,
        shift_window: r.shift_window,
        created_at: now,
        updated_at: now,
      }));
      const assigns = body.assignments.map((a) => ({
        id: safeUUID(),
        employee_id: a.employee_id,
        brand_id: id,
        process_id: a.process_id,
        assignment_role: a.assignment_role,
        shift_window: a.shift_window,
        allocation_percent: a.allocation_percent ?? null,
        is_active: true,
        created_at: now,
        updated_at: now,
      }));

      if (ctx.mode === "local") {
        ctx.db.brands.push(brand);
        ctx.db.brand_processes.push(...bps);
        ctx.db.working_rules.push(...rules);
        ctx.db.employee_assignments.push(...assigns);
      } else {
        const { error } = await ctx.client.from("brands").insert(brand);
        if (error) throw new Error(error.message);
        if (bps.length > 0) {
          const { error: e1 } = await ctx.client.from("brand_processes").insert(bps);
          if (e1) throw new Error(e1.message);
        }
        if (rules.length > 0) {
          const { error: e2 } = await ctx.client.from("working_rules").insert(rules);
          if (e2) throw new Error(e2.message);
        }
        if (assigns.length > 0) {
          const { error: e3 } = await ctx.client.from("employee_assignments").insert(assigns);
          if (e3) throw new Error(e3.message);
        }
      }

      await appendAuditLog(ctx, {
        entity_type: "brand",
        entity_id: id,
        action: "created",
        actor: "operations_manager",
        details: { code: brand.code, name: brand.name },
      });

      return brand;
    });

    return NextResponse.json({ ok: true, brand: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to create brand" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const body = UpdateBrandSchema.parse(await req.json());
    const now = new Date().toISOString();

    const updated = await mutateDataset(async (ctx) => {
      if (ctx.mode === "local") {
        const idx = ctx.db.brands.findIndex((b) => b.id === body.id);
        if (idx === -1) throw new Error("Brand not found");
        const next = {
          ...ctx.db.brands[idx],
          ...(body.code !== undefined ? { code: body.code.toUpperCase() } : {}),
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.pod_id !== undefined ? { pod_id: body.pod_id } : {}),
          ...(body.holiday_calendar_id !== undefined
            ? { holiday_calendar_id: body.holiday_calendar_id }
            : {}),
          ...(body.tier !== undefined ? { tier: body.tier } : {}),
          ...(body.is_active !== undefined ? { is_active: body.is_active } : {}),
          ...(body.notes !== undefined ? { notes: body.notes } : {}),
          updated_at: now,
        };
        ctx.db.brands[idx] = next;

        if (body.brand_processes) {
          ctx.db.brand_processes = ctx.db.brand_processes.filter(
            (bp) => bp.brand_id !== body.id
          );
          ctx.db.brand_processes.push(
            ...body.brand_processes.map((bp) => ({
              id: safeUUID(),
              brand_id: body.id,
              process_id: bp.process_id,
              is_active: bp.is_active,
              min_daily_staff: bp.min_daily_staff,
              workload_weight: bp.workload_weight ?? null,
              created_at: now,
              updated_at: now,
            }))
          );
        }

        if (body.working_rules) {
          ctx.db.working_rules = ctx.db.working_rules.filter(
            (r) => r.brand_id !== body.id
          );
          ctx.db.working_rules.push(
            ...body.working_rules.map((r) => ({
              id: safeUUID(),
              brand_id: body.id,
              process_id: r.process_id,
              rule_type: r.rule_type,
              operating_days: r.operating_days,
              observe_public_holidays: r.observe_public_holidays,
              min_staff_weekday: r.min_staff_weekday,
              min_staff_saturday: r.min_staff_saturday,
              min_staff_sunday: r.min_staff_sunday,
              day_specific_min_staff: r.day_specific_min_staff,
              shift_window: r.shift_window,
              created_at: now,
              updated_at: now,
            }))
          );
        }

        if (body.assignments) {
          ctx.db.employee_assignments = ctx.db.employee_assignments.filter(
            (ea) => ea.brand_id !== body.id
          );
          ctx.db.employee_assignments.push(
            ...body.assignments.map((a) => ({
              id: safeUUID(),
              employee_id: a.employee_id,
              brand_id: body.id,
              process_id: a.process_id,
              assignment_role: a.assignment_role,
              shift_window: a.shift_window,
              allocation_percent: a.allocation_percent ?? null,
              is_active: true,
              created_at: now,
              updated_at: now,
            }))
          );
        }

        await appendAuditLog(ctx, {
          entity_type: "brand",
          entity_id: body.id,
          action: "updated",
          actor: "operations_manager",
          details: { name: next.name, is_active: next.is_active },
        });
        return next;
      }

      const patch: Record<string, unknown> = { updated_at: now };
      if (body.code !== undefined) patch.code = body.code.toUpperCase();
      if (body.name !== undefined) patch.name = body.name;
      if (body.pod_id !== undefined) patch.pod_id = body.pod_id;
      if (body.holiday_calendar_id !== undefined) patch.holiday_calendar_id = body.holiday_calendar_id;
      if (body.tier !== undefined) patch.tier = body.tier;
      if (body.is_active !== undefined) patch.is_active = body.is_active;
      if (body.notes !== undefined) patch.notes = body.notes;

      const { data, error } = await ctx.client
        .from("brands")
        .update(patch)
        .eq("id", body.id)
        .select("*")
        .single();
      if (error) throw new Error(error.message);

      if (body.brand_processes) {
        await ctx.client.from("brand_processes").delete().eq("brand_id", body.id);
        if (body.brand_processes.length > 0) {
          const { error: e1 } = await ctx.client.from("brand_processes").insert(
            body.brand_processes.map((bp) => ({
              id: safeUUID(),
              brand_id: body.id,
              process_id: bp.process_id,
              is_active: bp.is_active,
              min_daily_staff: bp.min_daily_staff,
              workload_weight: bp.workload_weight ?? null,
              created_at: now,
              updated_at: now,
            }))
          );
          if (e1) throw new Error(e1.message);
        }
      }

      if (body.working_rules) {
        await ctx.client.from("working_rules").delete().eq("brand_id", body.id);
        if (body.working_rules.length > 0) {
          const { error: e2 } = await ctx.client.from("working_rules").insert(
            body.working_rules.map((r) => ({
              id: safeUUID(),
              brand_id: body.id,
              process_id: r.process_id,
              rule_type: r.rule_type,
              operating_days: r.operating_days,
              observe_public_holidays: r.observe_public_holidays,
              min_staff_weekday: r.min_staff_weekday,
              min_staff_saturday: r.min_staff_saturday,
              min_staff_sunday: r.min_staff_sunday,
              day_specific_min_staff: r.day_specific_min_staff,
              shift_window: r.shift_window,
              created_at: now,
              updated_at: now,
            }))
          );
          if (e2) throw new Error(e2.message);
        }
      }

      if (body.assignments) {
        await ctx.client.from("employee_assignments").delete().eq("brand_id", body.id);
        if (body.assignments.length > 0) {
          const { error: e3 } = await ctx.client.from("employee_assignments").insert(
            body.assignments.map((a) => ({
              id: safeUUID(),
              employee_id: a.employee_id,
              brand_id: body.id,
              process_id: a.process_id,
              assignment_role: a.assignment_role,
              shift_window: a.shift_window,
              allocation_percent: a.allocation_percent ?? null,
              is_active: true,
              created_at: now,
              updated_at: now,
            }))
          );
          if (e3) throw new Error(e3.message);
        }
      }

      await appendAuditLog(ctx, {
        entity_type: "brand",
        entity_id: body.id,
        action: "updated",
        actor: "operations_manager",
        details: patch,
      });

      return data;
    });

    return NextResponse.json({ ok: true, brand: updated });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to update brand" },
      { status: 400 }
    );
  }
}
