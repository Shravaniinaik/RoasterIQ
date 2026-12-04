import type {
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
  WorkingRule,
  WorkspaceDataset,
} from "@/lib/types";
import { generateMonthlyRoster } from "@/lib/scheduling/generator";

// Deterministic UUIDs so repeated seeding is 100% idempotent
const POD_IDS = {
  alpha: "10000000-0000-4000-8000-000000000001",
  beta: "10000000-0000-4000-8000-000000000002",
  gamma: "10000000-0000-4000-8000-000000000003",
  delta: "10000000-0000-4000-8000-000000000004",
  epsilon: "10000000-0000-4000-8000-000000000005",
} as const;

const PROC_IDS = {
  CS: "20000000-0000-4000-8000-000000000001",
  ACC: "20000000-0000-4000-8000-000000000002",
  NDR: "20000000-0000-4000-8000-000000000003",
  RET: "20000000-0000-4000-8000-000000000004",
  VIP: "20000000-0000-4000-8000-000000000005",
} as const;

const CAL_IDS = {
  india: "30000000-0000-4000-8000-000000000001",
  global: "30000000-0000-4000-8000-000000000002",
} as const;

function empId(num: number): string {
  return `40000000-0000-4000-8000-${String(num).padStart(12, "0")}`;
}
function brandId(num: number): string {
  return `50000000-0000-4000-8000-${String(num).padStart(12, "0")}`;
}
function rowId(prefix: string, num: number): string {
  return `${prefix}-0000-4000-8000-${String(num).padStart(12, "0")}`;
}

export function buildSeedDataset(): WorkspaceDataset {
  const ts = "2026-11-25T09:00:00.000Z";

  const pods: Pod[] = [
    {
      id: POD_IDS.alpha,
      code: "POD-ALPHA",
      name: "Pod Alpha — Core Commerce",
      description: "High-velocity D2C daily essentials and personal care accounts.",
      lead_employee_id: empId(1),
      is_active: true,
      created_at: ts,
      updated_at: ts,
    },
    {
      id: POD_IDS.beta,
      code: "POD-BETA",
      name: "Pod Beta — Wellness & Beauty",
      description: "Skincare, nutrition, and subscription wellness brands.",
      lead_employee_id: empId(2),
      is_active: true,
      created_at: ts,
      updated_at: ts,
    },
    {
      id: POD_IDS.gamma,
      code: "POD-GAMMA",
      name: "Pod Gamma — Lifestyle & Apparel",
      description: "Fashion, footwear, and multi-process seasonal D2C brands.",
      lead_employee_id: empId(3),
      is_active: true,
      created_at: ts,
      updated_at: ts,
    },
    {
      id: POD_IDS.delta,
      code: "POD-DELTA",
      name: "Pod Delta — Home & Gourmet",
      description: "Homeware, artisan food, and specialty beverage operations.",
      lead_employee_id: empId(4),
      is_active: true,
      created_at: ts,
      updated_at: ts,
    },
    {
      id: POD_IDS.epsilon,
      code: "POD-EPSILON",
      name: "Pod Epsilon — Electronics & Mobility",
      description: "Consumer electronics, audio, and high-SLA technical support pods.",
      lead_employee_id: empId(5),
      is_active: true,
      created_at: ts,
      updated_at: ts,
    },
  ];

  const rawEmployees: Array<{
    n: number;
    name: string;
    pod: keyof typeof POD_IDS;
    role: Employee["role"];
    off: number | null;
    maxLoad: number;
    maxProc: number;
    skills: Array<{ p: keyof typeof PROC_IDS; lvl: EmployeeSkill["proficiency_level"] }>;
    notes?: string;
  }> = [
    // 5 Pod Leads
    { n: 1, name: "Aarav Kulkarni", pod: "alpha", role: "pod_lead", off: 0, maxLoad: 100, maxProc: 3, skills: [{ p: "CS", lvl: "primary" }, { p: "ACC", lvl: "primary" }, { p: "NDR", lvl: "backup" }], notes: "Pod Alpha Lead & cross-trained escalation backup" },
    { n: 2, name: "Meera Deshmukh", pod: "beta", role: "pod_lead", off: 0, maxLoad: 100, maxProc: 3, skills: [{ p: "CS", lvl: "primary" }, { p: "RET", lvl: "primary" }, { p: "ACC", lvl: "backup" }], notes: "Pod Beta Lead" },
    { n: 3, name: "Rohan Verma", pod: "gamma", role: "pod_lead", off: 1, maxLoad: 100, maxProc: 3, skills: [{ p: "CS", lvl: "primary" }, { p: "ACC", lvl: "primary" }, { p: "NDR", lvl: "primary" }, { p: "RET", lvl: "backup" }], notes: "Pod Gamma Lead" },
    { n: 4, name: "Sneha Iyer", pod: "delta", role: "pod_lead", off: 0, maxLoad: 100, maxProc: 3, skills: [{ p: "CS", lvl: "primary" }, { p: "NDR", lvl: "primary" }, { p: "RET", lvl: "backup" }], notes: "Pod Delta Lead" },
    { n: 5, name: "Vikram Nair", pod: "epsilon", role: "pod_lead", off: 2, maxLoad: 110, maxProc: 3, skills: [{ p: "CS", lvl: "primary" }, { p: "NDR", lvl: "primary" }, { p: "VIP", lvl: "primary" }], notes: "Pod Epsilon Lead" },

    // Pod Alpha (6 more -> 7 total)
    { n: 6, name: "Priya Sharma", pod: "alpha", role: "senior_specialist", off: 3, maxLoad: 110, maxProc: 3, skills: [{ p: "CS", lvl: "primary" }, { p: "ACC", lvl: "primary" }, { p: "NDR", lvl: "primary" }], notes: "Dedicated specialist for Velora Botanics (365-day)" },
    { n: 7, name: "Karan Bansal", pod: "alpha", role: "senior_specialist", off: 0, maxLoad: 120, maxProc: 4, skills: [{ p: "CS", lvl: "primary" }, { p: "ACC", lvl: "primary" }, { p: "RET", lvl: "backup" }], notes: "Multi-brand specialist (Nuvio Care + PulseFit ACC backup)" },
    { n: 8, name: "Tanvi Joshi", pod: "alpha", role: "agent", off: 4, maxLoad: 100, maxProc: 3, skills: [{ p: "CS", lvl: "primary" }, { p: "ACC", lvl: "backup" }, { p: "NDR", lvl: "backup" }], notes: "Cross-trained backup for Pod Alpha brands" },
    { n: 9, name: "Siddharth Menon", pod: "alpha", role: "senior_specialist", off: 0, maxLoad: 110, maxProc: 3, skills: [{ p: "CS", lvl: "primary" }, { p: "ACC", lvl: "primary" }, { p: "NDR", lvl: "primary" }], notes: "Dedicated specialist for PulseFit Gear" },
    { n: 10, name: "Nikhil Arora", pod: "alpha", role: "agent", off: 5, maxLoad: 100, maxProc: 3, skills: [{ p: "CS", lvl: "backup" }, { p: "NDR", lvl: "primary" }, { p: "ACC", lvl: "backup" }] },
    { n: 11, name: "Ritika Sengupta", pod: "alpha", role: "agent", off: 6, maxLoad: 100, maxProc: 3, skills: [{ p: "CS", lvl: "primary" }, { p: "RET", lvl: "primary" }] },

    // Pod Beta (5 more -> 6 total)
    { n: 12, name: "Neha Kapoor", pod: "beta", role: "senior_specialist", off: 2, maxLoad: 100, maxProc: 3, skills: [{ p: "CS", lvl: "primary" }, { p: "RET", lvl: "primary" }, { p: "ACC", lvl: "backup" }], notes: "Dedicated specialist for Zestora Foods" },
    { n: 13, name: "Ananya Rao", pod: "beta", role: "senior_specialist", off: 0, maxLoad: 100, maxProc: 3, skills: [{ p: "CS", lvl: "primary" }, { p: "NDR", lvl: "primary" }], notes: "Dedicated specialist for Kanso Living" },
    { n: 14, name: "Varun Krishnan", pod: "beta", role: "agent", off: 4, maxLoad: 100, maxProc: 3, skills: [{ p: "CS", lvl: "primary" }, { p: "RET", lvl: "backup" }, { p: "NDR", lvl: "backup" }] },
    { n: 15, name: "Shreya Chatterjee", pod: "beta", role: "agent", off: 1, maxLoad: 100, maxProc: 3, skills: [{ p: "CS", lvl: "backup" }, { p: "ACC", lvl: "primary" }, { p: "RET", lvl: "primary" }] },
    { n: 16, name: "Manish Tiwari", pod: "beta", role: "agent", off: 3, maxLoad: 100, maxProc: 3, skills: [{ p: "NDR", lvl: "primary" }, { p: "CS", lvl: "backup" }] },

    // Pod Gamma (6 more -> 7 total)
    { n: 17, name: "Riya Sen", pod: "gamma", role: "senior_specialist", off: 2, maxLoad: 100, maxProc: 3, skills: [{ p: "CS", lvl: "primary" }, { p: "ACC", lvl: "backup" }], notes: "Trellis & Co. Customer Support owner" },
    { n: 18, name: "Aditya Malhotra", pod: "gamma", role: "senior_specialist", off: 3, maxLoad: 100, maxProc: 3, skills: [{ p: "ACC", lvl: "primary" }, { p: "RET", lvl: "backup" }], notes: "Trellis & Co. ACC owner" },
    { n: 19, name: "Pooja Hegde", pod: "gamma", role: "senior_specialist", off: 0, maxLoad: 100, maxProc: 3, skills: [{ p: "NDR", lvl: "primary" }, { p: "RET", lvl: "primary" }, { p: "CS", lvl: "backup" }], notes: "Trellis & Co. NDR & Retention owner" },
    { n: 20, name: "Divya Joshi", pod: "gamma", role: "senior_specialist", off: 0, maxLoad: 100, maxProc: 3, skills: [{ p: "CS", lvl: "primary" }, { p: "NDR", lvl: "primary" }], notes: "Dedicated specialist for LoomCraft Studio" },
    { n: 21, name: "Kunal Bhatt", pod: "gamma", role: "agent", off: 5, maxLoad: 100, maxProc: 3, skills: [{ p: "CS", lvl: "primary" }, { p: "ACC", lvl: "primary" }, { p: "NDR", lvl: "backup" }] },
    { n: 22, name: "Ira Kulkarni", pod: "gamma", role: "agent", off: 4, maxLoad: 100, maxProc: 3, skills: [{ p: "RET", lvl: "primary" }, { p: "CS", lvl: "backup" }] },

    // Pod Delta (4 more -> 5 total)
    { n: 23, name: "Kabir Mehta", pod: "delta", role: "senior_specialist", off: 1, maxLoad: 110, maxProc: 3, skills: [{ p: "CS", lvl: "primary" }, { p: "ACC", lvl: "primary" }, { p: "RET", lvl: "primary" }], notes: "Dedicated specialist for Aura Brews" },
    { n: 24, name: "Sanya Saxena", pod: "delta", role: "agent", off: 2, maxLoad: 100, maxProc: 3, skills: [{ p: "CS", lvl: "primary" }, { p: "ACC", lvl: "backup" }, { p: "RET", lvl: "backup" }] },
    { n: 25, name: "Pranav Gokhale", pod: "delta", role: "agent", off: 6, maxLoad: 100, maxProc: 3, skills: [{ p: "NDR", lvl: "primary" }, { p: "CS", lvl: "backup" }] },
    { n: 26, name: "Aisha Qureshi", pod: "delta", role: "agent", off: 0, maxLoad: 100, maxProc: 3, skills: [{ p: "ACC", lvl: "primary" }, { p: "RET", lvl: "primary" }] },

    // Pod Epsilon (6 more -> 7 total -> 32 employees total)
    { n: 27, name: "Devansh Gupta", pod: "epsilon", role: "senior_specialist", off: 2, maxLoad: 100, maxProc: 3, skills: [{ p: "CS", lvl: "primary" }, { p: "VIP", lvl: "backup" }], notes: "Apexia Tech shared CS lead specialist" },
    { n: 28, name: "Nandini Pillai", pod: "epsilon", role: "senior_specialist", off: 4, maxLoad: 100, maxProc: 3, skills: [{ p: "CS", lvl: "primary" }, { p: "ACC", lvl: "backup" }], notes: "Apexia Tech shared CS specialist" },
    { n: 29, name: "Harshvardhan Roy", pod: "epsilon", role: "senior_specialist", off: 0, maxLoad: 100, maxProc: 3, skills: [{ p: "NDR", lvl: "primary" }, { p: "VIP", lvl: "primary" }, { p: "CS", lvl: "backup" }], notes: "Apexia Tech NDR & VIP Concierge" },
    { n: 30, name: "Ishaan Chatterjee", pod: "epsilon", role: "senior_specialist", off: 0, maxLoad: 100, maxProc: 3, skills: [{ p: "CS", lvl: "primary" }, { p: "NDR", lvl: "primary" }], notes: "Dedicated specialist for Solvik Audio" },
    { n: 31, name: "Rhea Fernandes", pod: "epsilon", role: "agent", off: 3, maxLoad: 100, maxProc: 3, skills: [{ p: "CS", lvl: "primary" }, { p: "NDR", lvl: "backup" }, { p: "VIP", lvl: "backup" }] },
    { n: 32, name: "Yashwant Reddy", pod: "epsilon", role: "operations_manager", off: 0, maxLoad: 120, maxProc: 4, skills: [{ p: "CS", lvl: "primary" }, { p: "ACC", lvl: "primary" }, { p: "NDR", lvl: "primary" }, { p: "RET", lvl: "primary" }], notes: "Central Operations Manager & emergency cross-pod floater" },
  ];

  const employees: Employee[] = rawEmployees.map((e) => ({
    id: empId(e.n),
    employee_code: `EMP-${String(e.n).padStart(3, "0")}`,
    full_name: e.name,
    email: `${e.name.toLowerCase().replace(/[^a-z]+/g, ".")}@demo.rosteriq.local`,
    pod_id: POD_IDS[e.pod],
    role: e.role,
    employment_status: "active",
    preferred_weekly_off_day: e.off,
    max_daily_workload: e.maxLoad,
    max_concurrent_processes: e.maxProc,
    notes: e.notes ?? "",
    created_at: ts,
    updated_at: ts,
  }));

  const processes: OperationalProcess[] = [
    {
      id: PROC_IDS.CS,
      code: "CS",
      name: "Customer Support",
      description: "Inbound omnichannel tickets, order queries, and SLA responses.",
      default_workload_weight: 40,
      is_active: true,
      created_at: ts,
      updated_at: ts,
    },
    {
      id: PROC_IDS.ACC,
      code: "ACC",
      name: "Abandoned Cart Conversions",
      description: "Proactive outreach and checkout recovery campaigns.",
      default_workload_weight: 25,
      is_active: true,
      created_at: ts,
      updated_at: ts,
    },
    {
      id: PROC_IDS.NDR,
      code: "NDR",
      name: "Non-Delivery Reports",
      description: "Courier exception handling, address verification, and re-attempt coordination.",
      default_workload_weight: 25,
      is_active: true,
      created_at: ts,
      updated_at: ts,
    },
    {
      id: PROC_IDS.RET,
      code: "RET",
      name: "Retention",
      description: "Subscription saves, loyalty outreach, and win-back workflows.",
      default_workload_weight: 25,
      is_active: true,
      created_at: ts,
      updated_at: ts,
    },
    {
      id: PROC_IDS.VIP,
      code: "VIP",
      name: "VIP Concierge",
      description: "High-AOV priority escalations and warranty concierge handling.",
      default_workload_weight: 35,
      is_active: true,
      created_at: ts,
      updated_at: ts,
    },
  ];

  const employee_skills: EmployeeSkill[] = [];
  let skillSeq = 1;
  for (const e of rawEmployees) {
    for (const sk of e.skills) {
      employee_skills.push({
        id: rowId("60000000", skillSeq++),
        employee_id: empId(e.n),
        process_id: PROC_IDS[sk.p],
        proficiency_level: sk.lvl,
        created_at: ts,
      });
    }
  }

  const holiday_calendars: HolidayCalendar[] = [
    {
      id: CAL_IDS.india,
      code: "IND-STD",
      name: "India Operations Calendar",
      region: "India (IST)",
      description: "Standard Indian national & festival public holiday calendar.",
      created_at: ts,
      updated_at: ts,
    },
    {
      id: CAL_IDS.global,
      code: "US-GLOBAL",
      name: "US / Global Brand Calendar",
      region: "United States",
      description: "US federal holiday calendar for international D2C brands.",
      created_at: ts,
      updated_at: ts,
    },
  ];

  const public_holidays: PublicHoliday[] = [
    {
      id: rowId("70000000", 1),
      holiday_calendar_id: CAL_IDS.india,
      holiday_date: "2026-11-08",
      name: "Diwali Holiday",
      is_optional: false,
      created_at: ts,
    },
    {
      id: rowId("70000000", 2),
      holiday_calendar_id: CAL_IDS.india,
      holiday_date: "2026-11-24",
      name: "Guru Nanak Jayanti",
      is_optional: false,
      created_at: ts,
    },
    {
      id: rowId("70000000", 3),
      holiday_calendar_id: CAL_IDS.india,
      holiday_date: "2026-12-25",
      name: "Christmas Day",
      is_optional: false,
      created_at: ts,
    },
    {
      id: rowId("70000000", 4),
      holiday_calendar_id: CAL_IDS.global,
      holiday_date: "2026-11-26",
      name: "Thanksgiving Day",
      is_optional: false,
      created_at: ts,
    },
    {
      id: rowId("70000000", 5),
      holiday_calendar_id: CAL_IDS.global,
      holiday_date: "2026-12-25",
      name: "Christmas Day (Global)",
      is_optional: false,
      created_at: ts,
    },
    {
      id: rowId("70000000", 6),
      holiday_calendar_id: null,
      holiday_date: "2027-01-01",
      name: "New Year's Day",
      is_optional: false,
      created_at: ts,
    },
    {
      id: rowId("70000000", 7),
      holiday_calendar_id: CAL_IDS.india,
      holiday_date: "2027-01-26",
      name: "Republic Day",
      is_optional: false,
      created_at: ts,
    },
  ];

  // 10 Brands: 8 single-employee (80%) + 2 multi-employee (20%)
  const brands: Brand[] = [
    {
      id: brandId(1),
      code: "VELORA",
      name: "Velora Botanics",
      pod_id: POD_IDS.alpha,
      holiday_calendar_id: CAL_IDS.india,
      tier: "enterprise",
      is_active: true,
      notes: "Single-employee 365-day skincare brand (CS, ACC, NDR).",
      created_at: ts,
      updated_at: ts,
    },
    {
      id: brandId(2),
      code: "KANSO",
      name: "Kanso Living",
      pod_id: POD_IDS.beta,
      holiday_calendar_id: CAL_IDS.india,
      tier: "standard",
      is_active: true,
      notes: "Single-employee wellness homeware; Sundays & public holidays off.",
      created_at: ts,
      updated_at: ts,
    },
    {
      id: brandId(3),
      code: "AURA",
      name: "Aura Brews",
      pod_id: POD_IDS.delta,
      holiday_calendar_id: CAL_IDS.india,
      tier: "priority",
      is_active: true,
      notes: "Single-employee specialty coffee brand; daily except public holidays (Sundays active).",
      created_at: ts,
      updated_at: ts,
    },
    {
      id: brandId(4),
      code: "LOOMCRAFT",
      name: "LoomCraft Studio",
      pod_id: POD_IDS.gamma,
      holiday_calendar_id: CAL_IDS.india,
      tier: "standard",
      is_active: true,
      notes: "Single-employee artisanal apparel; Sundays & public holidays off.",
      created_at: ts,
      updated_at: ts,
    },
    {
      id: brandId(5),
      code: "PULSEFIT",
      name: "PulseFit Gear",
      pod_id: POD_IDS.alpha,
      holiday_calendar_id: CAL_IDS.global,
      tier: "priority",
      is_active: true,
      notes: "Mixed process rules: CS runs 365 days; ACC & NDR run Mon–Sat except holidays.",
      created_at: ts,
      updated_at: ts,
    },
    {
      id: brandId(6),
      code: "ZESTORA",
      name: "Zestora Foods",
      pod_id: POD_IDS.beta,
      holiday_calendar_id: CAL_IDS.india,
      tier: "standard",
      is_active: true,
      notes: "Single-employee nutrition brand; daily except public holidays.",
      created_at: ts,
      updated_at: ts,
    },
    {
      id: brandId(7),
      code: "NUVIO",
      name: "Nuvio Care",
      pod_id: POD_IDS.alpha,
      holiday_calendar_id: CAL_IDS.india,
      tier: "standard",
      is_active: true,
      notes: "Single-employee personal care brand; Sundays & public holidays off.",
      created_at: ts,
      updated_at: ts,
    },
    {
      id: brandId(8),
      code: "SOLVIK",
      name: "Solvik Audio",
      pod_id: POD_IDS.epsilon,
      holiday_calendar_id: CAL_IDS.global,
      tier: "priority",
      is_active: true,
      notes: "Single-employee audio accessories; Sundays & public holidays off.",
      created_at: ts,
      updated_at: ts,
    },
    {
      id: brandId(9),
      code: "TRELLIS",
      name: "Trellis & Co.",
      pod_id: POD_IDS.gamma,
      holiday_calendar_id: CAL_IDS.india,
      tier: "enterprise",
      is_active: true,
      notes: "Multi-employee (3 specialists) handling distinct processes across CS, ACC, NDR, Retention.",
      created_at: ts,
      updated_at: ts,
    },
    {
      id: brandId(10),
      code: "APEXIA",
      name: "Apexia Tech",
      pod_id: POD_IDS.epsilon,
      holiday_calendar_id: CAL_IDS.global,
      tier: "enterprise",
      is_active: true,
      notes: "Multi-employee (3 specialists) with shared CS (min 2 Mon–Sat, 1 Sun) + NDR & VIP Concierge.",
      created_at: ts,
      updated_at: ts,
    },
  ];

  const brand_processes: BrandProcess[] = [];
  const working_rules: WorkingRule[] = [];
  let bpSeq = 1;
  let wrSeq = 1;

  const addBP = (bNum: number, proc: keyof typeof PROC_IDS, minStaff = 1, weight?: number) => {
    brand_processes.push({
      id: rowId("80000000", bpSeq++),
      brand_id: brandId(bNum),
      process_id: PROC_IDS[proc],
      is_active: true,
      min_daily_staff: minStaff,
      workload_weight: weight ?? null,
      created_at: ts,
      updated_at: ts,
    });
  };

  const addRule = (
    bNum: number,
    proc: keyof typeof PROC_IDS | null,
    ruleType: WorkingRule["rule_type"],
    opDays: number[],
    observeHolidays: boolean,
    minWeekday = 1,
    minSat = 1,
    minSun = 1
  ) => {
    working_rules.push({
      id: rowId("90000000", wrSeq++),
      brand_id: brandId(bNum),
      process_id: proc ? PROC_IDS[proc] : null,
      rule_type: ruleType,
      operating_days: opDays,
      observe_public_holidays: observeHolidays,
      min_staff_weekday: minWeekday,
      min_staff_saturday: minSat,
      min_staff_sunday: minSun,
      day_specific_min_staff: {},
      shift_window: "full_day",
      created_at: ts,
      updated_at: ts,
    });
  };

  // Brand 1: Velora Botanics (365-day, single employee)
  addBP(1, "CS", 1);
  addBP(1, "ACC", 1);
  addBP(1, "NDR", 1);
  addRule(1, null, "365_days", [0, 1, 2, 3, 4, 5, 6], false, 1, 1, 1);

  // Brand 2: Kanso Living (Sundays & holidays off)
  addBP(2, "CS", 1);
  addBP(2, "NDR", 1);
  addRule(2, null, "sundays_and_holidays_off", [1, 2, 3, 4, 5, 6], true, 1, 1, 0);

  // Brand 3: Aura Brews (Daily except holidays - Sundays operating!)
  addBP(3, "CS", 1);
  addBP(3, "ACC", 1);
  addBP(3, "RET", 1);
  addRule(3, null, "daily_except_holidays", [0, 1, 2, 3, 4, 5, 6], true, 1, 1, 1);

  // Brand 4: LoomCraft Studio (Sundays & holidays off)
  addBP(4, "CS", 1);
  addBP(4, "NDR", 1);
  addRule(4, null, "sundays_and_holidays_off", [1, 2, 3, 4, 5, 6], true, 1, 1, 0);

  // Brand 5: PulseFit Gear (Mixed: CS 365 days; ACC & NDR Mon-Sat except holidays)
  addBP(5, "CS", 1);
  addBP(5, "ACC", 1);
  addBP(5, "NDR", 1);
  addRule(5, null, "sundays_and_holidays_off", [1, 2, 3, 4, 5, 6], true, 1, 1, 0);
  addRule(5, "CS", "365_days", [0, 1, 2, 3, 4, 5, 6], false, 1, 1, 1);

  // Brand 6: Zestora Foods (Daily except holidays)
  addBP(6, "CS", 1);
  addBP(6, "RET", 1);
  addRule(6, null, "daily_except_holidays", [0, 1, 2, 3, 4, 5, 6], true, 1, 1, 1);

  // Brand 7: Nuvio Care (Sundays & holidays off)
  addBP(7, "CS", 1);
  addBP(7, "ACC", 1);
  addRule(7, null, "sundays_and_holidays_off", [1, 2, 3, 4, 5, 6], true, 1, 1, 0);

  // Brand 8: Solvik Audio (Sundays & holidays off)
  addBP(8, "CS", 1);
  addBP(8, "NDR", 1);
  addRule(8, null, "sundays_and_holidays_off", [1, 2, 3, 4, 5, 6], true, 1, 1, 0);

  // Brand 9: Trellis & Co. (3 employees, separate processes, different schedules)
  addBP(9, "CS", 1);
  addBP(9, "ACC", 1);
  addBP(9, "NDR", 1);
  addBP(9, "RET", 1);
  addRule(9, null, "sundays_and_holidays_off", [1, 2, 3, 4, 5, 6], true, 1, 1, 0);
  addRule(9, "CS", "365_days", [0, 1, 2, 3, 4, 5, 6], false, 1, 1, 1);
  addRule(9, "ACC", "daily_except_holidays", [0, 1, 2, 3, 4, 5, 6], true, 1, 1, 1);

  // Brand 10: Apexia Tech (3 employees, shared CS requiring 2 Mon-Sat & 1 Sun)
  addBP(10, "CS", 2);
  addBP(10, "NDR", 1);
  addBP(10, "VIP", 1);
  addRule(10, null, "daily_except_holidays", [0, 1, 2, 3, 4, 5, 6], true, 1, 1, 1);
  addRule(10, "CS", "365_days", [0, 1, 2, 3, 4, 5, 6], false, 2, 2, 1);

  // Employee Assignments
  const employee_assignments: EmployeeAssignment[] = [];
  let eaSeq = 1;
  const addAssign = (
    eNum: number,
    bNum: number,
    proc: keyof typeof PROC_IDS,
    role: EmployeeAssignment["assignment_role"]
  ) => {
    employee_assignments.push({
      id: rowId("a0000000", eaSeq++),
      employee_id: empId(eNum),
      brand_id: brandId(bNum),
      process_id: PROC_IDS[proc],
      assignment_role: role,
      shift_window: "full_day",
      allocation_percent: null,
      is_active: true,
      created_at: ts,
      updated_at: ts,
    });
  };

  // Single-employee brands (1..8)
  addAssign(6, 1, "CS", "dedicated");
  addAssign(6, 1, "ACC", "dedicated");
  addAssign(6, 1, "NDR", "dedicated");

  addAssign(13, 2, "CS", "dedicated");
  addAssign(13, 2, "NDR", "dedicated");

  addAssign(23, 3, "CS", "dedicated");
  addAssign(23, 3, "ACC", "dedicated");
  addAssign(23, 3, "RET", "dedicated");

  addAssign(20, 4, "CS", "dedicated");
  addAssign(20, 4, "NDR", "dedicated");

  addAssign(9, 5, "CS", "dedicated");
  addAssign(9, 5, "ACC", "dedicated");
  addAssign(9, 5, "NDR", "dedicated");

  addAssign(12, 6, "CS", "dedicated");
  addAssign(12, 6, "RET", "dedicated");

  addAssign(7, 7, "CS", "dedicated");
  addAssign(7, 7, "ACC", "dedicated");

  addAssign(30, 8, "CS", "dedicated");
  addAssign(30, 8, "NDR", "dedicated");

  // Multi-brand cross-support: Karan Bansal (7) also serves as backup on PulseFit ACC
  // Wait: keep PulseFit as 1-employee primary + multi-brand workload check when Karan covers PulseFit or let Karan cover Nuvio + PulseFit ACC backup
  // Actually let's check: keeping 8 brands with 1 assigned employee keeps the 80% invariant crystal clear,
  // AND let's assign Pooja Hegde (19) on Trellis NDR+RET while Karan (7) stays dedicated to Nuvio.
  // Let's also assign Nandini Pillai (28) to Apexia CS + shared Solvik? No, keep 8 strictly single-employee (80%) and 2 multi-employee (20%).
  // Wait: what about an employee assigned across multiple brands? Let's make Priya Sharma (6) OR Tanvi Joshi (8)?
  // If Karan (7) is dedicated to Nuvio Care (7) AND also handles Retention/ACC or backup on Trellis & Co (9) or Apexia (10), then 8 brands (1..8) still have ONLY 1 employee each, while Karan works across Nuvio Care + Trellis/Apexia!
  addAssign(7, 9, "ACC", "backup");

  // Brand 9: Trellis & Co. (3 primary specialists on separate processes + Karan backup on ACC)
  addAssign(17, 9, "CS", "primary");
  addAssign(18, 9, "ACC", "primary");
  addAssign(19, 9, "NDR", "primary");
  addAssign(19, 9, "RET", "primary");

  // Brand 10: Apexia Tech (Devansh + Nandini share CS; Harshvardhan handles NDR + VIP)
  addAssign(27, 10, "CS", "shared");
  addAssign(28, 10, "CS", "shared");
  addAssign(29, 10, "NDR", "primary");
  addAssign(29, 10, "VIP", "primary");

  // Leave Requests & Availability Overrides for December 2026 & November 2026
  const leave_requests: LeaveRequest[] = [
    {
      id: rowId("b0000000", 1),
      employee_id: empId(6), // Priya Sharma (Velora Botanics - 365 day single-employee)
      leave_type: "planned_leave",
      start_date: "2026-12-15",
      end_date: "2026-12-16",
      status: "approved",
      reason: "Family wedding travel",
      reviewed_by: "Aarav Kulkarni",
      reviewed_at: "2026-11-28T10:00:00.000Z",
      created_at: ts,
      updated_at: ts,
    },
    {
      id: rowId("b0000000", 2),
      employee_id: empId(18), // Aditya Malhotra (Trellis ACC)
      leave_type: "planned_leave",
      start_date: "2026-12-18",
      end_date: "2026-12-19",
      status: "approved",
      reason: "Outstation personal commitment",
      reviewed_by: "Rohan Verma",
      reviewed_at: "2026-11-29T11:30:00.000Z",
      created_at: ts,
      updated_at: ts,
    },
    {
      id: rowId("b0000000", 3),
      employee_id: empId(27), // Devansh Gupta (Apexia shared CS)
      leave_type: "comp_off",
      start_date: "2026-12-12",
      end_date: "2026-12-12",
      status: "approved",
      reason: "Comp-off for November release weekend coverage",
      reviewed_by: "Vikram Nair",
      reviewed_at: "2026-12-01T09:15:00.000Z",
      created_at: ts,
      updated_at: ts,
    },
    {
      id: rowId("b0000000", 4),
      employee_id: empId(23), // Kabir Mehta (Aura Brews)
      leave_type: "planned_leave",
      start_date: "2026-12-21",
      end_date: "2026-12-22",
      status: "pending",
      reason: "Year-end family trip",
      reviewed_by: null,
      reviewed_at: null,
      created_at: ts,
      updated_at: ts,
    },
    {
      id: rowId("b0000000", 5),
      employee_id: empId(12), // Neha Kapoor (Zestora Foods)
      leave_type: "sick_leave",
      start_date: "2026-12-09",
      end_date: "2026-12-09",
      status: "pending",
      reason: "Medical appointment",
      reviewed_by: null,
      reviewed_at: null,
      created_at: ts,
      updated_at: ts,
    },
    {
      id: rowId("b0000000", 6),
      employee_id: empId(13), // Ananya Rao (Kanso Living)
      leave_type: "planned_leave",
      start_date: "2026-12-28",
      end_date: "2026-12-29",
      status: "rejected",
      reason: "End-of-quarter dispatch surge — reschedule to Jan",
      reviewed_by: "Meera Deshmukh",
      reviewed_at: "2026-12-02T14:20:00.000Z",
      created_at: ts,
      updated_at: ts,
    },
    {
      id: rowId("b0000000", 7),
      employee_id: empId(20), // Divya Joshi
      leave_type: "planned_leave",
      start_date: "2026-11-18",
      end_date: "2026-11-19",
      status: "approved",
      reason: "November personal leave",
      reviewed_by: "Rohan Verma",
      reviewed_at: "2026-11-10T09:00:00.000Z",
      created_at: ts,
      updated_at: ts,
    },
  ];

  const employee_availability: EmployeeAvailability[] = [
    {
      id: rowId("c0000000", 1),
      employee_id: empId(9), // Siddharth Menon
      availability_date: "2026-12-20",
      availability_type: "comp_off",
      reason: "Comp-off for holiday shift coverage",
      created_at: ts,
      updated_at: ts,
    },
    {
      id: rowId("c0000000", 2),
      employee_id: empId(28), // Nandini Pillai
      availability_date: "2026-12-10",
      availability_type: "weekly_off_override",
      reason: "Swapped weekly off from Thursday to Thursday Dec 10",
      created_at: ts,
      updated_at: ts,
    },
  ];

  // Generate November 2026 (published historical roster) and December 2026 (active operational draft)
  const novGenerated = generateMonthlyRoster({
    year: 2026,
    month: 11,
    version: 1,
    name: "November 2026 — Published Baseline",
    employees,
    brands,
    processes,
    brand_processes,
    working_rules,
    employee_skills,
    employee_assignments,
    employee_availability,
    leave_requests,
    public_holidays,
  });
  novGenerated.period.id = rowId("d0000000", 1);
  novGenerated.period.status = "published";
  novGenerated.period.published_at = "2026-10-29T16:00:00.000Z";
  novGenerated.period.published_by = "Yashwant Reddy";
  for (const e of novGenerated.entries) {
    e.roster_period_id = novGenerated.period.id;
  }
  for (const a of novGenerated.assignments) {
    a.roster_period_id = novGenerated.period.id;
  }

  const decGenerated = generateMonthlyRoster({
    year: 2026,
    month: 12,
    version: 1,
    name: "December 2026 — Operations Plan v1",
    employees,
    brands,
    processes,
    brand_processes,
    working_rules,
    employee_skills,
    employee_assignments,
    employee_availability,
    leave_requests,
    public_holidays,
  });
  decGenerated.period.id = rowId("d0000000", 2);
  for (const e of decGenerated.entries) {
    e.roster_period_id = decGenerated.period.id;
  }
  for (const a of decGenerated.assignments) {
    a.roster_period_id = decGenerated.period.id;
  }

  return {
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
    roster_periods: [decGenerated.period, novGenerated.period],
    roster_entries: [...decGenerated.entries, ...novGenerated.entries],
    roster_assignments: [...decGenerated.assignments, ...novGenerated.assignments],
    simulation_scenarios: [],
    simulation_changes: [],
    audit_logs: [
      {
        id: rowId("e0000000", 1),
        entity_type: "roster_period",
        entity_id: novGenerated.period.id,
        action: "published",
        actor: "Yashwant Reddy",
        details: { month: "2026-11", coverage_score: novGenerated.period.coverage_score },
        created_at: "2026-10-29T16:00:00.000Z",
      },
      {
        id: rowId("e0000000", 2),
        entity_type: "roster_period",
        entity_id: decGenerated.period.id,
        action: "generated",
        actor: "RosterIQ Engine",
        details: { month: "2026-12", coverage_score: decGenerated.period.coverage_score },
        created_at: ts,
      },
    ],
  };
}
