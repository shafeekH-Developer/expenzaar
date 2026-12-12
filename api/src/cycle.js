// A statement period ("pay cycle") that starts on the same day each month.
// Day 13 and month "2026-12" is 13 December to 12 January. Day 1 is the calendar month.
// The day is 1 to 28, so every month has it.

const pad = (n) => String(n).padStart(2, "0");

// "2026-01" moved by a number of months.
function shiftMonth(month, delta) {
  const [y, m] = month.split("-").map(Number);
  const index = y * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`;
}

// { start, end, last }: start and last are the first and last day included; end is the day after
// (use it with "< end" in SQL).
function cycleRange(month, day) {
  const start = `${month}-${pad(day)}`;
  const end = `${shiftMonth(month, 1)}-${pad(day)}`;
  const lastDate = new Date(`${end}T00:00:00Z`);
  lastDate.setUTCDate(lastDate.getUTCDate() - 1);
  return { start, end, last: lastDate.toISOString().slice(0, 10) };
}

// Which period is this date in? It is named by the month it starts in.
// ("2026-12-20", 13) -> "2026-12"; ("2027-01-05", 13) -> "2026-12".
function cycleMonth(today, day) {
  const month = today.slice(0, 7);
  return Number(today.slice(8, 10)) >= day ? month : shiftMonth(month, -1);
}

// How many days into its period is this date? (0 on the first day.)
function daysIntoCycle(today, month, day) {
  const toUtc = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  return Math.round((toUtc(today) - toUtc(`${month}-${pad(day)}`)) / 86400000);
}

module.exports = { cycleRange, shiftMonth, cycleMonth, daysIntoCycle };