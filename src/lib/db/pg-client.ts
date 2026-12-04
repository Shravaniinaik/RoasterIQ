import { Pool, types } from "pg";

// Parse DATE as YYYY-MM-DD string, TIMESTAMPTZ as ISO string, and NUMERIC as number
types.setTypeParser(1082, (val: string) => val);
types.setTypeParser(1184, (val: string) => new Date(val).toISOString());
types.setTypeParser(1700, (val: string) => Number(val));

const JSONB_COLUMNS = new Set([
  "day_specific_min_staff",
  "validation_summary",
  "impact_summary",
  "payload",
  "details",
]);

const ALLOWED_TABLES = new Set([
  "pods",
  "employees",
  "processes",
  "employee_skills",
  "holiday_calendars",
  "public_holidays",
  "brands",
  "brand_processes",
  "working_rules",
  "employee_assignments",
  "employee_availability",
  "leave_requests",
  "roster_periods",
  "roster_entries",
  "roster_assignments",
  "simulation_scenarios",
  "simulation_changes",
  "audit_logs",
]);

function quoteIdent(name: string): string {
  if (!/^[a-z_][a-z0-9_]*$/i.test(name)) {
    throw new Error(`Invalid SQL identifier: ${name}`);
  }
  return `"${name}"`;
}

function serializeParam(col: string, val: unknown): unknown {
  if (val === undefined) return null;
  if (JSONB_COLUMNS.has(col) && val !== null) {
    return typeof val === "string" ? val : JSON.stringify(val);
  }
  return val;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DynamicData = any;

interface QueryResult<T = DynamicData> {
  data: T | null;
  error: { message: string } | null;
  count?: number | null;
}

type WhereClause =
  | { kind: "eq"; col: string; val: unknown }
  | { kind: "neq"; col: string; val: unknown }
  | { kind: "in"; col: string; vals: unknown[] }
  | { kind: "gte"; col: string; val: unknown }
  | { kind: "lte"; col: string; val: unknown };

class PgQueryBuilder<T = DynamicData> implements PromiseLike<QueryResult<T>> {
  private pool: Pool;
  private table: string;
  private op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
  private selectCols = "*";
  private countMode = false;
  private headOnly = false;
  private payloadRows: Record<string, unknown>[] = [];
  private updatePatch: Record<string, unknown> = {};
  private conflictCols: string[] = [];
  private wheres: WhereClause[] = [];
  private rangeSlice: { from: number; to: number } | null = null;
  private wantSingle = false;
  private wantReturning = false;

  constructor(pool: Pool, table: string) {
    if (!ALLOWED_TABLES.has(table)) {
      throw new Error(`Unsupported table: ${table}`);
    }
    this.pool = pool;
    this.table = table;
  }

  select(cols = "*", opts?: { count?: "exact"; head?: boolean }): this {
    if (this.op === "select") {
      this.selectCols = cols;
      this.countMode = opts?.count === "exact";
      this.headOnly = Boolean(opts?.head);
    } else {
      this.wantReturning = true;
      this.selectCols = cols;
    }
    return this;
  }

  insert(rows: object | object[]): this {
    this.op = "insert";
    this.payloadRows = (Array.isArray(rows) ? rows : [rows]) as Record<
      string,
      unknown
    >[];
    return this;
  }

  upsert(
    rows: object | object[],
    opts?: { onConflict?: string }
  ): this {
    this.op = "upsert";
    this.payloadRows = (Array.isArray(rows) ? rows : [rows]) as Record<
      string,
      unknown
    >[];
    this.conflictCols = (opts?.onConflict ?? "id")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return this;
  }

  update(patch: object): this {
    this.op = "update";
    this.updatePatch = patch as Record<string, unknown>;
    return this;
  }

  delete(): this {
    this.op = "delete";
    return this;
  }

  eq(col: string, val: unknown): this {
    this.wheres.push({ kind: "eq", col, val });
    return this;
  }

  neq(col: string, val: unknown): this {
    this.wheres.push({ kind: "neq", col, val });
    return this;
  }

  in(col: string, vals: unknown[]): this {
    this.wheres.push({ kind: "in", col, vals });
    return this;
  }

  gte(col: string, val: unknown): this {
    this.wheres.push({ kind: "gte", col, val });
    return this;
  }

  lte(col: string, val: unknown): this {
    this.wheres.push({ kind: "lte", col, val });
    return this;
  }

  range(from: number, to: number): this {
    this.rangeSlice = { from, to };
    return this;
  }

  single(): this {
    this.wantSingle = true;
    return this;
  }

  private buildWhere(params: unknown[]): string {
    if (this.wheres.length === 0) return "";
    const parts: string[] = [];
    for (const w of this.wheres) {
      const colSql = quoteIdent(w.col);
      if (w.kind === "eq") {
        if (w.val === null) {
          parts.push(`${colSql} IS NULL`);
        } else {
          params.push(w.val);
          parts.push(`${colSql} = $${params.length}`);
        }
      } else if (w.kind === "neq") {
        if (w.val === null) {
          parts.push(`${colSql} IS NOT NULL`);
        } else {
          params.push(w.val);
          parts.push(`${colSql} <> $${params.length}`);
        }
      } else if (w.kind === "gte") {
        params.push(w.val);
        parts.push(`${colSql} >= $${params.length}`);
      } else if (w.kind === "lte") {
        params.push(w.val);
        parts.push(`${colSql} <= $${params.length}`);
      } else if (w.kind === "in") {
        if (w.vals.length === 0) {
          parts.push("FALSE");
        } else {
          params.push(w.vals);
          parts.push(`${colSql} = ANY($${params.length})`);
        }
      }
    }
    return `WHERE ${parts.join(" AND ")}`;
  }

  private async execute(): Promise<QueryResult<T>> {
    try {
      const tblSql = `public.${quoteIdent(this.table)}`;
      const params: unknown[] = [];

      if (this.op === "select") {
        const whereSql = this.buildWhere(params);
        if (this.headOnly && this.countMode) {
          const res = await this.pool.query(
            `SELECT COUNT(*)::int AS cnt FROM ${tblSql} ${whereSql}`,
            params
          );
          return {
            data: null,
            error: null,
            count: res.rows[0]?.cnt ?? 0,
          };
        }
        const colsSql =
          this.selectCols === "*"
            ? "*"
            : this.selectCols
                .split(",")
                .map((c) => quoteIdent(c.trim()))
                .join(", ");
        let limitSql = "";
        if (this.rangeSlice) {
          const limit = this.rangeSlice.to - this.rangeSlice.from + 1;
          params.push(limit, this.rangeSlice.from);
          limitSql = `LIMIT $${params.length - 1} OFFSET $${params.length}`;
        }
        const res = await this.pool.query(
          `SELECT ${colsSql} FROM ${tblSql} ${whereSql} ${limitSql}`,
          params
        );
        const rows = res.rows;
        return {
          data: (this.wantSingle ? rows[0] ?? null : rows) as T,
          error: null,
          count: this.countMode ? rows.length : undefined,
        };
      }

      if (this.op === "insert" || this.op === "upsert") {
        if (this.payloadRows.length === 0) {
          return { data: (this.wantSingle ? null : []) as T, error: null };
        }
        const cols = Object.keys(this.payloadRows[0]);
        const colsSql = cols.map(quoteIdent).join(", ");
        const valueTuples: string[] = [];

        for (const row of this.payloadRows) {
          const placeholders: string[] = [];
          for (const col of cols) {
            params.push(serializeParam(col, row[col]));
            const cast = JSONB_COLUMNS.has(col) ? "::jsonb" : "";
            placeholders.push(`$${params.length}${cast}`);
          }
          valueTuples.push(`(${placeholders.join(", ")})`);
        }

        let conflictSql = "";
        if (this.op === "upsert" && this.conflictCols.length > 0) {
          const conflictTarget = this.conflictCols.map(quoteIdent).join(", ");
          const updateCols = cols.filter((c) => !this.conflictCols.includes(c));
          if (updateCols.length > 0) {
            const updates = updateCols
              .map((c) => `${quoteIdent(c)} = EXCLUDED.${quoteIdent(c)}`)
              .join(", ");
            conflictSql = `ON CONFLICT (${conflictTarget}) DO UPDATE SET ${updates}`;
          } else {
            conflictSql = `ON CONFLICT (${conflictTarget}) DO NOTHING`;
          }
        }

        const returningSql = this.wantReturning ? "RETURNING *" : "";
        const sql = `INSERT INTO ${tblSql} (${colsSql}) VALUES ${valueTuples.join(", ")} ${conflictSql} ${returningSql}`;
        const res = await this.pool.query(sql, params);
        return {
          data: (this.wantSingle ? res.rows[0] ?? null : res.rows) as T,
          error: null,
        };
      }

      if (this.op === "update") {
        const entries = Object.entries(this.updatePatch);
        const setParts: string[] = [];
        for (const [col, val] of entries) {
          params.push(serializeParam(col, val));
          const cast = JSONB_COLUMNS.has(col) ? "::jsonb" : "";
          setParts.push(`${quoteIdent(col)} = $${params.length}${cast}`);
        }
        const whereSql = this.buildWhere(params);
        const returningSql = this.wantReturning ? "RETURNING *" : "";
        const sql = `UPDATE ${tblSql} SET ${setParts.join(", ")} ${whereSql} ${returningSql}`;
        const res = await this.pool.query(sql, params);
        return {
          data: (this.wantSingle ? res.rows[0] ?? null : res.rows) as T,
          error: null,
        };
      }

      // delete
      const whereSql = this.buildWhere(params);
      const res = await this.pool.query(`DELETE FROM ${tblSql} ${whereSql}`, params);
      return { data: res.rows as unknown as T, error: null };
    } catch (err) {
      return {
        data: null,
        error: { message: err instanceof Error ? err.message : "PostgreSQL error" },
      };
    }
  }

  then<TResult1 = QueryResult<T>, TResult2 = never>(
    onfulfilled?: ((value: QueryResult<T>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

export class PgDbClient {
  public pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({
      connectionString,
      max: 8,
      ssl: connectionString.includes("localhost")
        ? undefined
        : { rejectUnauthorized: false },
    });
  }

  from(table: string): PgQueryBuilder {
    return new PgQueryBuilder(this.pool, table);
  }
}

const globalForPg = globalThis as unknown as { __rosteriqPgClient?: PgDbClient };

export function getPgClient(connectionString: string): PgDbClient {
  if (!globalForPg.__rosteriqPgClient) {
    globalForPg.__rosteriqPgClient = new PgDbClient(connectionString);
  }
  return globalForPg.__rosteriqPgClient;
}
