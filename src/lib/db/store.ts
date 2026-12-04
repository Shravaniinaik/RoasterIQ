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
import { PgDbClient, getPgClient } from "./pg-client";
import { buildSeedDataset } from "./seed-data";

export type StorageBackendMode = "supabase" | "postgres" | "local";
export type RemoteDbClient = SupabaseClient | PgDbClient;

function getPostgresConnectionString(): string | null {
  const url =
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    "";
  return url.trim() ? url.trim() : null;
}

export function getStorageMode(): StorageBackendMode {
  const explicit = process.env.ROSTERIQ_STORAGE_MODE;
  if (explicit === "local") return "local";

  const hasSupabase =
    Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
    Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY) &&
    !process.env.NEXT_PUBLIC_SUPABASE_URL?.includes("your-project-ref");

  if (hasSupabase) return "supabase";
  if (getPostgresConnectionString()) return "postgres";
  return "local";
}

function getRemoteClient(): { mode: "supabase" | "postgres"; client: RemoteDbClient } {
  const mode = getStorageMode();
  if (mode === "supabase") {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const client = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return { mode: "supabase", client };
  }
  const pgUrl = getPostgresConnectionString();
  if (!pgUrl) {
    throw new Error("Missing PostgreSQL DATABASE_URL / POSTGRES_URL.");
  }
  return { mode: "postgres", client: getPgClient(pgUrl) };
}

let pgSchemaEnsured = false;
async function ensurePostgresSchema(client: PgDbClient): Promise<void> {
  if (pgSchemaEnsured) return;
  const check = await client.pool.query(
    `SELECT to_regclass('public.employees') AS tbl`
  );
  if (!check.rows[0]?.tbl) {
    const migrationPath = path.join(
      process.cwd(),
      "supabase",
      "migrations",
      "001_initial_schema.sql"
    );
    const sql = fs.readFileSync(migrationPath, "utf8");
    await client.pool.query(sql);
  }
  pgSchemaEnsured = true;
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

async function fetchAllRows<T>(client: RemoteDbClient, table: string): Promise<T[]> {
  const all: T[] = [];
  let from = 0;
  const pageSize = 1000;
  while (true) {
    const { data, error } = await client
      .from(table)
      .select("*")
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`Database select failed on ${table}: ${error.message}`);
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

  const remote = getRemoteClient();
  if (remote.mode === "postgres") {
    await ensurePostgresSchema(remote.client as PgDbClient);
  }
  const client = remote.client;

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
  existingClient?: RemoteDbClient
): Promise<WorkspaceDataset> {
  const remote = existingClient
    ? { mode: getStorageMode(), client: existingClient }
    : getRemoteClient();
  if (remote.client instanceof PgDbClient) {
    await ensurePostgresSchema(remote.client);
  }
  const client = remote.client;
  const seed = buildSeedDataset();

  const podsWithoutLeads = seed.pods.map((p) => ({ ...p, lead_employee_id: null }));
  const { error: podErr } = await client
    .from("pods")
    .upsert(podsWithoutLeads, { onConflict: "id" });
  if (podErr) throw new Error(`Seed pods failed: ${podErr.message}`);

  const { error: empErr } = await client
    .from("employees")
    .upsert(seed.employees, { onConflict: "id" });
  if (empErr) throw new Error(`Seed employees failed: ${empErr.message}`);

  for (const p of seed.pods) {
    if (p.lead_employee_id) {
      const { error } = await client
        .from("pods")
        .update({ lead_employee_id: p.lead_employee_id })
        .eq("id", p.id);
      if (error) throw new Error(`Seed pod lead update failed: ${error.message}`);
    }
  }

  const steps: Array<{ table: string; rows: Record<string, unknown>[] }> = [
    { table: "processes", rows: seed.processes as unknown as Record<string, unknown>[] },
    { table: "employee_skills", rows: seed.employee_skills as unknown as Record<string, unknown>[] },
    { table: "holiday_calendars", rows: seed.holiday_calendars as unknown as Record<string, unknown>[] },
    { table: "public_holidays", rows: seed.public_holidays as unknown as Record<string, unknown>[] },
    { table: "brands", rows: seed.brands as unknown as Record<string, unknown>[] },
    { table: "brand_processes", rows: seed.brand_processes as unknown as Record<string, unknown>[] },
    { table: "working_rules", rows: seed.working_rules as unknown as Record<string, unknown>[] },
    { table: "employee_assignments", rows: seed.employee_assignments as unknown as Record<string, unknown>[] },
    { table: "employee_availability", rows: seed.employee_availability as unknown as Record<string, unknown>[] },
    { table: "leave_requests", rows: seed.leave_requests as unknown as Record<string, unknown>[] },
    { table: "roster_periods", rows: seed.roster_periods as unknown as Record<string, unknown>[] },
  ];

  for (const s of steps) {
    if (s.rows.length === 0) continue;
    const { error } = await client.from(s.table).upsert(s.rows, { onConflict: "id" });
    if (error) throw new Error(`Seed ${s.table} failed: ${error.message}`);
  }

  const batchUpsert = async (table: string, rows: Record<string, unknown>[]) => {
    const chunkSize = 250;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize);
      const { error } = await client.from(table).upsert(chunk, { onConflict: "id" });
      if (error) throw new Error(`Seed ${table} chunk failed: ${error.message}`);
    }
  };

  await batchUpsert(
    "roster_entries",
    seed.roster_entries as unknown as Record<string, unknown>[]
  );
  await batchUpsert(
    "roster_assignments",
    seed.roster_assignments as unknown as Record<string, unknown>[]
  );
  if (seed.audit_logs.length > 0) {
    const { error } = await client
      .from("audit_logs")
      .upsert(seed.audit_logs as unknown as Record<string, unknown>[], {
        onConflict: "id",
      });
    if (error) throw new Error(`Seed audit_logs failed: ${error.message}`);
  }

  return seed;
}

export async function mutateDataset<T>(
  mutator: (
    ctx:
      | { mode: "local"; db: WorkspaceDataset }
      | { mode: "supabase" | "postgres"; client: RemoteDbClient }
  ) => Promise<T>
): Promise<T> {
  const mode = getStorageMode();
  if (mode === "local") {
    const db = ensureLocalDb();
    const res = await mutator({ mode: "local", db });
    saveLocalDb(db);
    return res;
  }
  const remote = getRemoteClient();
  if (remote.mode === "postgres") {
    await ensurePostgresSchema(remote.client as PgDbClient);
  }
  return mutator({ mode: remote.mode, client: remote.client });
}

export async function appendAuditLog(
  ctx:
    | { mode: "local"; db: WorkspaceDataset }
    | { mode: "supabase" | "postgres"; client: RemoteDbClient },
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
  await ctx.client.from("audit_logs").insert(row as unknown as Record<string, unknown>);
}
