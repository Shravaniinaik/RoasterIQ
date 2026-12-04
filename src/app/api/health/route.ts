import { NextResponse } from "next/server";
import { getStorageMode, loadWorkspaceDataset, seedSupabaseIdempotent } from "@/lib/db/store";
import { buildSeedDataset } from "@/lib/db/seed-data";
import fs from "node:fs";
import path from "node:path";

export async function GET() {
  try {
    const { mode, dataset } = await loadWorkspaceDataset();
    return NextResponse.json({
      ok: true,
      storage_mode: mode,
      counts: {
        pods: dataset.pods.length,
        employees: dataset.employees.length,
        brands: dataset.brands.length,
        processes: dataset.processes.length,
        roster_periods: dataset.roster_periods.length,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Health check failed" },
      { status: 500 }
    );
  }
}

export async function POST() {
  try {
    const mode = getStorageMode();
    if (mode === "supabase") {
      await seedSupabaseIdempotent();
    } else {
      const seed = buildSeedDataset();
      const dbPath = path.join(process.cwd(), ".local-db", "rosteriq.json");
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
      fs.writeFileSync(dbPath, JSON.stringify(seed, null, 2), "utf8");
    }
    return NextResponse.json({ ok: true, mode, message: "Database seeded idempotently." });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Seed failed" },
      { status: 500 }
    );
  }
}
