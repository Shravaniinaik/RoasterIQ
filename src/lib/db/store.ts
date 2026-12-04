import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";
import type {
  AuditLog,
  Brand,
  BrandProcess,
  Employee,
  EmployeeAssignment,
  EmployeeAvailability,
  EmployeeSkill,
  HolidayCalendar,
  LeaveRequest,
  OperationalProcess,
  Pod,
  PublicHoliday,
  RosterAssignment,
  RosterEntry,
  RosterPeriod,
  SimulationChange,
  SimulationScenario,
  WorkingRule,
  WorkspaceDataset,
} from "@/lib/types";
import { buildSeedDataset } from "./seed-data";

export type StorageBackendMode = "supabase" | "local";

export function getStorageMode(): StorageBackendMode {
  const explicit = process.env.ROSTERIQ_STORAGE_MODE;
  const hasSupabase =
    Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
    Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY) &&
    !process.env.NEXT_PUBLIC_SUPABASE_URL?.includes("your-project-ref");

  if (explicit === "local") return "local";
  if (hasSupabase) return "supabase";
  return "local";
}

function getSupabaseAdmin(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY for Supabase store."
    );
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const LOCAL_DB_PATH = path.join(process.cwd(), ".local-db", "rosteriq.json");

function ensureLocalDb(): WorkspaceDataset {
  const dir = path.dirname(LOCAL_DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  if (!fs.existsSync(LOCAL_DB_PATH)) {
    const seed = buildSeedDataset();
    fs.writeFileSync(LOCAL_DB_PATH, JSON.stringify(seed, null, 2), "utf8");
    return seed;
  }
  const raw = fs.readFileSync(LOCAL_DB_PATH, "utf8");
  return JSON.parse(raw) as WorkspaceDataset;
}

function saveLocalDb(data: WorkspaceDataset): void {
  const dir = path.dirname(LOCAL_DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(LOCAL_DB_PATH, JSON.stringify(data, null, 2), "utf8");
}

async function fetchAllRows<T>(client: SupabaseClient, table: string): Promise<T[]> {
  // Fetch in pages of 1000 to avoid Supabase default 1000-row cap on roster_entries/assignments
  const all: T[] = [];
  let from = 0;
  const pageSize = 1000;
  while (true) {
    const { data, error } = await client
      .from(table)
      .select("*")
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`Supabase select failed on ${table}: ${error.message}`);
    const chunk = (data ?? []) as T[];
    all.push(...chunk);
    if (chunk.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

export async function loadWorkspaceDataset(): Promise<{
  mode: StorageBackendMode;
  dataset: WorkspaceDataset;
}> {
  const mode = getStorageMode();
  if (mode === "local") {
    return { mode, dataset: ensureLocalDb() };
  }

  const client = getSupabaseAdmin();
  const [
    pods,
    employees,
    processes,
    employee_skills,
    holiday_calendars,
    public_holidays,
    brands,
    brand_processes,
    working_rules,
    employee_assignments,
    employee_availability,
    leave_requests,
    roster_periods,
    roster_entries,
    roster_assignments,
    simulation_scenarios,
    simulation_changes,
    audit_logs,
  ] = await Promise.all([
    fetchAllRows<Pod>(client, "pods"),
    fetchAllRows<Employee>(client, "employees"),
    fetchAllRows<OperationalProcess>(client, "processes"),
    fetchAllRows<EmployeeSkill>(client, "employee_skills"),
    fetchAllRows<HolidayCalendar>(client, "holiday_calendars"),
    fetchAllRows<PublicHoliday>(client, "public_holidays"),
    fetchAllRows<Brand>(client, "brands"),
    fetchAllRows<BrandProcess>(client, "brand_processes"),
    fetchAllRows<WorkingRule>(client, "working_rules"),
    fetchAllRows<EmployeeAssignment>(client, "employee_assignments"),
    fetchAllRows<EmployeeAvailability>(client, "employee_availability"),
    fetchAllRows<LeaveRequest>(client, "leave_requests"),
    fetchAllRows<RosterPeriod>(client, "roster_periods"),
    fetchAllRows<RosterEntry>(client, "roster_entries"),
    fetchAllRows<RosterAssignment>(client, "roster_assignments"),
    fetchAllRows<SimulationScenario>(client, "simulation_scenarios"),
    fetchAllRows<SimulationChange>(client, "simulation_changes"),
    fetchAllRows<AuditLog>(client, "audit_logs"),
  ]);

  // Auto-seed idempotently on very first visit if database is completely empty
  if (pods.length === 0 && employees.length === 0 && brands.length === 0) {
    const seeded = await seedSupabaseIdempotent(client);
    return { mode, dataset: seeded };
  }

  return {
    mode,
    dataset: {
      pods,
      employees,
      processes,
      employee_skills,
      holiday_calendars,
      public_holidays,
      brands,
      brand_processes,
      working_rules,
      employee_assignments,
      employee_availability,
      leave_requests,
      roster_periods,
      roster_entries,
      roster_assignments,
      simulation_scenarios,
      simulation_changes,
      audit_logs,
    },
  };
}

export async function seedSupabaseIdempotent(
  existingClient?: SupabaseClient
): Promise<WorkspaceDataset> {
  const client = existingClient ?? getSupabaseAdmin();
  const seed = buildSeedDataset();

  // Insert pods first with lead_employee_id = null to avoid circular FK before employees exist
  const podsWithoutLeads = seed.pods.map((p) => ({ ...p, lead_employee_id: null }));
  const { error: podErr } = await client
    .from("pods")
    .upsert(podsWithoutLeads, { onConflict: "id" });
  if (podErr) throw new Error(`Seed pods failed: ${podErr.message}`);

  const { error: empErr } = await client
    .from("employees")
    .upsert(seed.employees, { onConflict: "id" });
  if (empErr) throw new Error(`Seed employees failed: ${empErr.message}`);

  // Update pod leads now that employees exist
  for (const p of seed.pods) {
    if (p.lead_employee_id) {
      const { error } = await client
        .from("pods")
        .update({ lead_employee_id: p.lead_employee_id })
        .eq("id", p.id);
      if (error) throw new Error(`Seed pod lead update failed: ${error.message}`);
    }
  }

  const steps: Array<{ table: string; rows: unknown[] }> = [
    { table: "processes", rows: seed.processes },
    { table: "employee_skills", rows: seed.employee_skills },
    { table: "holiday_calendars", rows: seed.holiday_calendars },
    { table: "public_holidays", rows: seed.public_holidays },
    { table: "brands", rows: seed.brands },
    { table: "brand_processes", rows: seed.brand_processes },
    { table: "working_rules", rows: seed.working_rules },
    { table: "employee_assignments", rows: seed.employee_assignments },
    { table: "employee_availability", rows: seed.employee_availability },
    { table: "leave_requests", rows: seed.leave_requests },
    { table: "roster_periods", rows: seed.roster_periods },
  ];

  for (const s of steps) {
    if (s.rows.length === 0) continue;
    const { error } = await client.from(s.table).upsert(s.rows, { onConflict: "id" });
    if (error) throw new Error(`Seed ${s.table} failed: ${error.message}`);
  }

  // Batch upsert roster entries and assignments
  const batchUpsert = async (table: string, rows: unknown[]) => {
    const chunkSize = 250;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const { error } = await client.from(table).upsert(chunk, { onConflict: "id" });
      if (error) throw new Error(`Seed ${table} chunk failed: ${error.message}`);
    }
  };

  await batchUpsert("roster_entries", seed.roster_entries);
  await batchUpsert("roster_assignments", seed.roster_assignments);
  if (seed.audit_logs.length > 0) {
    const { error } = await client
      .from("audit_logs")
      .upsert(seed.audit_logs, { onConflict: "id" });
    if (error) throw new Error(`Seed audit_logs failed: ${error.message}`);
  }

  return seed;
}

export async function mutateDataset<T>(
  mutator: (
    ctx:
      | { mode: "local"; db: WorkspaceDataset }
      | { mode: "supabase"; client: SupabaseClient }
  ) => Promise<T>
): Promise<T> {
  const mode = getStorageMode();
  if (mode === "local") {
    const db = ensureLocalDb();
    const res = await mutator({ mode: "local", db });
    saveLocalDb(db);
    return res;
  }
  const client = getSupabaseAdmin();
  return mutator({ mode: "supabase", client });
}

export async function appendAuditLog(
  ctx:
    | { mode: "local"; db: WorkspaceDataset }
    | { mode: "supabase"; client: SupabaseClient },
  log: Omit<AuditLog, "id" | "created_at">
): Promise<void> {
  const row: AuditLog = {
    id: crypto.randomUUID(),
    ...log,
    created_at: new Date().toISOString(),
  };
  if (ctx.mode === "local") {
    ctx.db.audit_logs.unshift(row);
    return;
  }
  await ctx.client.from("audit_logs").insert(row);
}
