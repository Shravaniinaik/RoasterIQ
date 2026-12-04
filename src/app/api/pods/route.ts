import { NextResponse } from "next/server";
import { z } from "zod";
import { appendAuditLog, mutateDataset } from "@/lib/db/store";
import { safeUUID } from "@/lib/utils";

const CreatePodSchema = z.object({
  code: z.string().trim().min(2).max(24),
  name: z.string().trim().min(2).max(120),
  description: z.string().max(400).default(""),
  lead_employee_id: z.string().uuid().nullable().optional(),
});

const UpdatePodSchema = CreatePodSchema.partial().extend({
  id: z.string().uuid(),
  is_active: z.boolean().optional(),
  member_employee_ids: z.array(z.string().uuid()).optional(),
});

export async function POST(req: Request) {
  try {
    const body = CreatePodSchema.parse(await req.json());
    const now = new Date().toISOString();
    const id = safeUUID();

    const pod = await mutateDataset(async (ctx) => {
      const row = {
        id,
        code: body.code.toUpperCase(),
        name: body.name,
        description: body.description,
        lead_employee_id: body.lead_employee_id ?? null,
        is_active: true,
        created_at: now,
        updated_at: now,
      };
      if (ctx.mode === "local") {
        ctx.db.pods.push(row);
      } else {
        const { error } = await ctx.client.from("pods").insert(row);
        if (error) throw new Error(error.message);
      }
      await appendAuditLog(ctx, {
        entity_type: "pod",
        entity_id: id,
        action: "created",
        actor: "operations_manager",
        details: { code: row.code, name: row.name },
      });
      return row;
    });

    return NextResponse.json({ ok: true, pod }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to create pod" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const body = UpdatePodSchema.parse(await req.json());
    const now = new Date().toISOString();

    const updated = await mutateDataset(async (ctx) => {
      if (ctx.mode === "local") {
        const idx = ctx.db.pods.findIndex((p) => p.id === body.id);
        if (idx === -1) throw new Error("Pod not found");
        const next = {
          ...ctx.db.pods[idx],
          ...(body.code !== undefined ? { code: body.code.toUpperCase() } : {}),
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
          ...(body.lead_employee_id !== undefined
            ? { lead_employee_id: body.lead_employee_id }
            : {}),
          ...(body.is_active !== undefined ? { is_active: body.is_active } : {}),
          updated_at: now,
        };
        ctx.db.pods[idx] = next;

        if (body.member_employee_ids) {
          for (const empId of body.member_employee_ids) {
            const emp = ctx.db.employees.find((e) => e.id === empId);
            if (emp) {
              emp.pod_id = body.id;
              emp.updated_at = now;
            }
          }
        }
        return next;
      }

      const patch: Record<string, unknown> = { updated_at: now };
      if (body.code !== undefined) patch.code = body.code.toUpperCase();
      if (body.name !== undefined) patch.name = body.name;
      if (body.description !== undefined) patch.description = body.description;
      if (body.lead_employee_id !== undefined) patch.lead_employee_id = body.lead_employee_id;
      if (body.is_active !== undefined) patch.is_active = body.is_active;

      const { data, error } = await ctx.client
        .from("pods")
        .update(patch)
        .eq("id", body.id)
        .select("*")
        .single();
      if (error) throw new Error(error.message);

      if (body.member_employee_ids && body.member_employee_ids.length > 0) {
        const { error: empErr } = await ctx.client
          .from("employees")
          .update({ pod_id: body.id, updated_at: now })
          .in("id", body.member_employee_ids);
        if (empErr) throw new Error(empErr.message);
      }

      await appendAuditLog(ctx, {
        entity_type: "pod",
        entity_id: body.id,
        action: "updated",
        actor: "operations_manager",
        details: patch,
      });

      return data;
    });

    return NextResponse.json({ ok: true, pod: updated });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to update pod" },
      { status: 400 }
    );
  }
}
