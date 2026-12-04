import { NextResponse } from "next/server";
import { z } from "zod";
import { appendAuditLog, mutateDataset } from "@/lib/db/store";
import { safeUUID } from "@/lib/utils";

const CreateEmployeeSchema = z.object({
  employee_code: z.string().trim().min(2).max(32),
  full_name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().nullable().optional(),
  pod_id: z.string().uuid(),
  role: z.enum(["agent", "senior_specialist", "pod_lead", "operations_manager"]),
  employment_status: z.enum(["active", "inactive"]).default("active"),
  preferred_weekly_off_day: z.number().int().min(0).max(6).nullable().optional(),
  max_daily_workload: z.number().int().min(20).max(300).default(100),
  max_concurrent_processes: z.number().int().min(1).max(8).default(3),
  notes: z.string().max(500).default(""),
  skills: z
    .array(
      z.object({
        process_id: z.string().uuid(),
        proficiency_level: z.enum(["primary", "backup", "trainee"]),
      })
    )
    .default([]),
});

const UpdateEmployeeSchema = CreateEmployeeSchema.partial().extend({
  id: z.string().uuid(),
});

export async function POST(req: Request) {
  try {
    const body = CreateEmployeeSchema.parse(await req.json());
    const now = new Date().toISOString();
    const id = safeUUID();

    const created = await mutateDataset(async (ctx) => {
      const emp = {
        id,
        employee_code: body.employee_code,
        full_name: body.full_name,
        email: body.email ?? null,
        pod_id: body.pod_id,
        role: body.role,
        employment_status: body.employment_status,
        preferred_weekly_off_day: body.preferred_weekly_off_day ?? null,
        max_daily_workload: body.max_daily_workload,
        max_concurrent_processes: body.max_concurrent_processes,
        notes: body.notes,
        created_at: now,
        updated_at: now,
      };
      const skills = body.skills.map((s) => ({
        id: safeUUID(),
        employee_id: id,
        process_id: s.process_id,
        proficiency_level: s.proficiency_level,
        created_at: now,
      }));

      if (ctx.mode === "local") {
        if (ctx.db.employees.some((e) => e.employee_code === body.employee_code)) {
          throw new Error(`Employee code ${body.employee_code} already exists.`);
        }
        ctx.db.employees.push(emp);
        ctx.db.employee_skills.push(...skills);
      } else {
        const { error } = await ctx.client.from("employees").insert(emp);
        if (error) throw new Error(error.message);
        if (skills.length > 0) {
          const { error: skErr } = await ctx.client.from("employee_skills").insert(skills);
          if (skErr) throw new Error(skErr.message);
        }
      }

      await appendAuditLog(ctx, {
        entity_type: "employee",
        entity_id: id,
        action: "created",
        actor: "operations_manager",
        details: { employee_code: emp.employee_code, full_name: emp.full_name },
      });

      return emp;
    });

    return NextResponse.json({ ok: true, employee: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to create employee" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const body = UpdateEmployeeSchema.parse(await req.json());
    const now = new Date().toISOString();

    const updated = await mutateDataset(async (ctx) => {
      if (ctx.mode === "local") {
        const idx = ctx.db.employees.findIndex((e) => e.id === body.id);
        if (idx === -1) throw new Error("Employee not found");
        const prev = ctx.db.employees[idx];
        const next = {
          ...prev,
          ...(body.employee_code !== undefined ? { employee_code: body.employee_code } : {}),
          ...(body.full_name !== undefined ? { full_name: body.full_name } : {}),
          ...(body.email !== undefined ? { email: body.email } : {}),
          ...(body.pod_id !== undefined ? { pod_id: body.pod_id } : {}),
          ...(body.role !== undefined ? { role: body.role } : {}),
          ...(body.employment_status !== undefined ? { employment_status: body.employment_status } : {}),
          ...(body.preferred_weekly_off_day !== undefined
            ? { preferred_weekly_off_day: body.preferred_weekly_off_day }
            : {}),
          ...(body.max_daily_workload !== undefined ? { max_daily_workload: body.max_daily_workload } : {}),
          ...(body.max_concurrent_processes !== undefined
            ? { max_concurrent_processes: body.max_concurrent_processes }
            : {}),
          ...(body.notes !== undefined ? { notes: body.notes } : {}),
          updated_at: now,
        };
        ctx.db.employees[idx] = next;

        if (body.skills) {
          ctx.db.employee_skills = ctx.db.employee_skills.filter(
            (s) => s.employee_id !== body.id
          );
          ctx.db.employee_skills.push(
            ...body.skills.map((s) => ({
              id: safeUUID(),
              employee_id: body.id,
              process_id: s.process_id,
              proficiency_level: s.proficiency_level,
              created_at: now,
            }))
          );
        }

        await appendAuditLog(ctx, {
          entity_type: "employee",
          entity_id: body.id,
          action: "updated",
          actor: "operations_manager",
          details: { status: next.employment_status },
        });
        return next;
      }

      const patchFields: Record<string, unknown> = { updated_at: now };
      for (const k of [
        "employee_code",
        "full_name",
        "email",
        "pod_id",
        "role",
        "employment_status",
        "preferred_weekly_off_day",
        "max_daily_workload",
        "max_concurrent_processes",
        "notes",
      ] as const) {
        if (body[k] !== undefined) patchFields[k] = body[k];
      }

      const { data, error } = await ctx.client
        .from("employees")
        .update(patchFields)
        .eq("id", body.id)
        .select("*")
        .single();
      if (error) throw new Error(error.message);

      if (body.skills) {
        await ctx.client.from("employee_skills").delete().eq("employee_id", body.id);
        if (body.skills.length > 0) {
          const { error: skErr } = await ctx.client.from("employee_skills").insert(
            body.skills.map((s) => ({
              id: safeUUID(),
              employee_id: body.id,
              process_id: s.process_id,
              proficiency_level: s.proficiency_level,
              created_at: now,
            }))
          );
          if (skErr) throw new Error(skErr.message);
        }
      }

      await appendAuditLog(ctx, {
        entity_type: "employee",
        entity_id: body.id,
        action: "updated",
        actor: "operations_manager",
        details: patchFields,
      });

      return data;
    });

    return NextResponse.json({ ok: true, employee: updated });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to update employee" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const id = z.string().uuid().parse(searchParams.get("id"));

    await mutateDataset(async (ctx) => {
      if (ctx.mode === "local") {
        const hasHistory = ctx.db.roster_entries.some((r) => r.employee_id === id);
        if (hasHistory) {
          throw new Error(
            "Employee has historical roster records and cannot be deleted. Deactivate the employee instead."
          );
        }
        ctx.db.employees = ctx.db.employees.filter((e) => e.id !== id);
        ctx.db.employee_skills = ctx.db.employee_skills.filter((s) => s.employee_id !== id);
        ctx.db.employee_assignments = ctx.db.employee_assignments.filter(
          (a) => a.employee_id !== id
        );
      } else {
        const { count } = await ctx.client
          .from("roster_entries")
          .select("id", { count: "exact", head: true })
          .eq("employee_id", id);
        if ((count ?? 0) > 0) {
          throw new Error(
            "Employee has historical roster records and cannot be deleted. Deactivate the employee instead."
          );
        }
        const { error } = await ctx.client.from("employees").delete().eq("id", id);
        if (error) throw new Error(error.message);
      }

      await appendAuditLog(ctx, {
        entity_type: "employee",
        entity_id: id,
        action: "deleted",
        actor: "operations_manager",
        details: {},
      });
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to delete employee" },
      { status: 400 }
    );
  }
}
