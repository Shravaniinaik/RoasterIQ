import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const DAY_NAMES_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const DAY_NAMES_FULL = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatMonthYear(year: number, month: number): string {
  return `${MONTH_NAMES[month - 1] ?? "Month"} ${year}`;
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function getMonthDates(year: number, month: number): string[] {
  const count = getDaysInMonth(year, month);
  const dates: string[] = [];
  for (let d = 1; d <= count; d++) {
    dates.push(`${year}-${pad2(month)}-${pad2(d)}`);
  }
  return dates;
}

export function parseISODateUTC(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
}

export function getDayOfWeek(dateStr: string): number {
  return parseISODateUTC(dateStr).getUTCDay();
}

export function addDaysISO(dateStr: string, days: number): string {
  const dt = parseISODateUTC(dateStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function formatShortDate(dateStr: string): string {
  const dt = parseISODateUTC(dateStr);
  const m = MONTH_NAMES[dt.getUTCMonth()]?.slice(0, 3) ?? "";
  return `${m} ${dt.getUTCDate()}`;
}

export function formatLongDate(dateStr: string): string {
  const dt = parseISODateUTC(dateStr);
  const m = MONTH_NAMES[dt.getUTCMonth()] ?? "";
  return `${m} ${dt.getUTCDate()}, ${dt.getUTCFullYear()}`;
}

export function isDateInRange(dateStr: string, start: string, end: string): boolean {
  return dateStr >= start && dateStr <= end;
}

export function getSundayWeekIndex(dateStr: string): number {
  // Groups days of a month into 7-day calendar weeks starting Sunday (or 1..7 chunks)
  const dayNum = Number(dateStr.slice(8, 10));
  return Math.floor((dayNum - 1) / 7);
}

export function getCalendarWeekKey(dateStr: string): string {
  const dt = parseISODateUTC(dateStr);
  const day = dt.getUTCDay();
  const sunday = new Date(dt);
  sunday.setUTCDate(dt.getUTCDate() - day);
  return sunday.toISOString().slice(0, 10);
}

export function safeUUID(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
