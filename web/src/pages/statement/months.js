// "2026-12" moved by a number of months: ("2026-12", -1) -> "2026-11", ("2026-01", -1) -> "2025-12"
export function shiftMonth(month, delta) {
  const [y, m] = month.split("-").map(Number);
  const index = y * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

// "2026-11" -> "November 2026"
const NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function longMonth(month) {
  const [y, m] = month.split("-").map(Number);
  return `${NAMES[m - 1]} ${y}`;
}
export function monthOnly(month) {
  return NAMES[Number(month.split("-")[1]) - 1];
}

const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n) => String(n).padStart(2, "0");

// The statement period that starts in this month, on the person's statement day.
// ("2026-12", 13) -> { start: "2026-12-13", last: "2027-01-12" }; day 1 is the calendar month.
export function cycleDates(month, day) {
  const start = `${month}-${pad(day)}`;
  const next = shiftMonth(month, 1);
  const last = new Date(Date.UTC(Number(next.slice(0, 4)), Number(next.slice(5, 7)) - 1, day - 1));
  return { start, last: last.toISOString().slice(0, 10) };
}

// Which period is today in? It is named by the month it starts in.
// today "2026-12-20", day 13 -> "2026-12"; today "2027-01-05", day 13 -> "2026-12".
export function cycleMonth(today, day) {
  const month = today.slice(0, 7);
  return Number(today.slice(8, 10)) >= day ? month : shiftMonth(month, -1);
}

// "13 Dec" from "2026-12-13"
function dayMonth(iso) {
  return `${Number(iso.slice(8, 10))} ${SHORT[Number(iso.slice(5, 7)) - 1]}`;
}

// "December 2026" for a calendar month, "13 Dec – 12 Jan 2027" for a cycle.
export function periodTitle(month, day) {
  if (day === 1) return longMonth(month);
  const { start, last } = cycleDates(month, day);
  return `${dayMonth(start)} – ${dayMonth(last)} ${last.slice(0, 4)}`;
}

// Short name for sentences: "December" or "13 Dec – 12 Jan".
export function periodName(month, day) {
  if (day === 1) return monthOnly(month);
  const { start, last } = cycleDates(month, day);
  return `${dayMonth(start)} – ${dayMonth(last)}`;
}

// 1 -> "1st", 13 -> "13th", 22 -> "22nd"
export function ordinal(n) {
  const rest = n % 100;
  if (rest >= 11 && rest <= 13) return `${n}th`;
  return `${n}${{ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th"}`;
}

// How many days into the period is today? (0 on its first day.)
export function daysIntoPeriod(today, month, day) {
  const { start } = cycleDates(month, day);
  return Math.round((Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10)) -
    Date.UTC(+start.slice(0, 4), +start.slice(5, 7) - 1, +start.slice(8, 10))) / 86400000);
}