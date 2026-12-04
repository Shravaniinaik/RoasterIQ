import { NextResponse } from "next/server";
import { z } from "zod";
import { appendAuditLog, mutateDataset } from "@/lib/db/store";
import { safeUUID } from "@/lib/utils";

const CreateProcessSchema = z.object({
  code: z.string().trim().min(2).max(16),
  name: z.string().trim().min(2).max(100),
  description: z.string().max(400).default(""),
  default_workload_weight: z.number().int().min(5).max(150).default(35),
});

const UpdateProcessSchema = CreateProcessSchema.partial().extend({
  id: z.string().uuid(),
  is_active: z.boolean().optional(),
});

export async function POST(req: Request) {
  try {
    const body = CreateProcessSchema.parse(await req.json());
    const now = new Date().toISOString();
    const id = safeUUID();

    const proc = await mutateDataset(async (ctx) => {
      const row = {
        id,
        code: body.code.toUpperCase(),
        name: body.name,
        description: body.description,
        default_workload_weight: body.default_workload_weight,
        is_active: true,
        created_at: now,
        updated_at: now,
      };
      if (ctx.mode === "local") {
        ctx.db.processes.push(row);
      } else {
        const { error } = await ctx.client.from("processes").insert(row);
        if (error) throw new Error(error.message);
      }
      await appendAuditLog(ctx, {
        entity_type: "process",
        entity_id: id,
        action: "created",
        actor: "operations_manager",
        details: { code: row.code, name: row.name },
      });
      return row;
    });

    return NextResponse.json({ ok: true, process: proc }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to create process" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const body = UpdateProcessSchema.parse(await req.json());
    const now = new Date().toISOString();

    const updated = await mutateDataset(async (ctx) => {
      if (ctx.mode === "local") {
        const idx = ctx.db.processes.findIndex((p) => p.id === body.id);
        if (idx === -1) throw new Error("Process not found");
        const next = {
          ...ctx.db.processes[idx],
          ...(body.code !== undefined ? { code: body.code.toUpperCase() } : {}),
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.description !== undefined ? { description: body.description } : {}),
          ...(body.default_workload_weight !== undefined
            ? { default_workload_weight: body.default_workload_weight }
            : {}),
          ...(body.is_active !== undefined ? { is_active: body.is_active } : {}),
          updated_at: now,
        };
        ctx.db.processes[idx] = next;
        return next;
      }

      const patch: Record<string, unknown> = { updated_at: now };
      if (body.code !== undefined) patch.code = body.code.toUpperCase();
      if (body.name !== undefined) patch.name = body.name;
      if (body.description !== undefined) patch.description = body.description;
      if (body.default_workload_weight !== undefined) {
        patch.default_workload_weight = body.default_workload_weight;
      }
      if (body.is_active !== undefined) patch.is_active = body.is_active;

      const { data, error } = await ctx.client
        .from("processes")
        .update(patch)
        .eq("id", body.id)
        .select("*")
        .single();
      if (error) throw new Error(error.message);

      await appendAuditLog(ctx, {
        entity_type: "process",
        entity_id: body.id,
        action: "updated",
        actor: "operations_manager",
        details: patch,
      });

      return data;
    });

    return NextResponse.json({ ok: true, process: updated });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to update process" },
      { status: 400 }
    );
  }
}
