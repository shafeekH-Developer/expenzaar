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