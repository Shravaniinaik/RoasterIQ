import { NextResponse } from "next/server";
import { loadWorkspaceDataset } from "@/lib/db/store";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { mode, dataset } = await loadWorkspaceDataset();
    return NextResponse.json({ ok: true, storage_mode: mode, dataset });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to load workspace" },
      { status: 500 }
    );
  }
}
