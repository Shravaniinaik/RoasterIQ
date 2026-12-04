import { NextResponse } from "next/server";
import { loadWorkspaceDataset } from "@/lib/db/store";
import {
  generateReportsWorkbookBuffer,
  generateRosterWorkbookBuffer,
} from "@/lib/export";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const kind = searchParams.get("kind") ?? "roster";
    const format = searchParams.get("format") === "csv" ? "csv" : "xlsx";
    const year = Number(searchParams.get("year") ?? "2026");
    const month = Number(searchParams.get("month") ?? "12");
    const podId = searchParams.get("podId") || undefined;
    const brandId = searchParams.get("brandId") || undefined;
    const processId = searchParams.get("processId") || undefined;

    const { dataset } = await loadWorkspaceDataset();
    const file =
      kind === "reports"
        ? await generateReportsWorkbookBuffer(dataset, year, month, format)
        : await generateRosterWorkbookBuffer(dataset, year, month, format, {
            podId,
            brandId,
            processId,
          });

    return new NextResponse(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        "Content-Type": file.contentType,
        "Content-Disposition": `attachment; filename="${file.filename}"`,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Export failed" },
      { status: 500 }
    );
  }
}
