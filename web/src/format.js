// Helpers for showing money and dates. Money is stored as whole paise (100 paise = 1 rupee).

const pad = (n) => String(n).padStart(2, "0");

// Today's date on THIS device, as YYYY-MM-DD. (toISOString would give the UTC date,
// which can be yesterday's date for someone in India early in the morning.)
export function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const whole = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const exact = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// 169600 -> "₹1,696". Whole rupees are rounded down, which is the safe way to show
// "what you can spend". Use { exact: true } to show paise as well: "₹1,696.00".
export function rupees(paise, { exact: showPaise = false } = {}) {
  const negative = paise < 0;
  const abs = Math.abs(paise);
  const text = showPaise || (abs > 0 && abs < 100) ? exact.format(abs / 100) : whole.format(Math.floor(abs / 100));
  return `${negative ? "−" : ""}₹${text}`;
}

// 12.5 -> "+12.5%", -25 -> "−25%". Nothing when there is no earlier amount to compare with.
export function changeText(percent) {
  if (percent === null || percent === undefined || percent === 0) return "";
  return `${percent > 0 ? "+" : "−"}${Math.abs(percent)}%`;
}

// 30000 -> "₹300.00 more", -18000 -> "₹180.00 less", 0 -> "Same"
export function differenceText(paise) {
  if (paise === 0) return "Same";
  return `${rupees(Math.abs(paise), { exact: true })} ${paise > 0 ? "more" : "less"}`;
}

// Is this text a valid amount in rupees? "40", "40.5" and "40.50" are; "4,0", "-5" and "1.234" are not.
export function isAmount(text, { allowZero = false } = {}) {
  const value = text.trim();
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(value)) return false;
  return allowZero || Number(value) > 0;
}

// "40.50" -> 4050 paise (only for text that passed isAmount)
export function toPaise(text) {
  return Math.round(Number(text.trim()) * 100);
}

// 4050 -> "40.50", for putting an amount back into a form field or an API call
export function paiseToInput(paise) {
  return (paise / 100).toFixed(2);
}

// 1 -> "1st", 2 -> "2nd", 5 -> "5th", 22 -> "22nd"
export function ordinal(n) {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  return `${n}${{ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th"}`;
}

// Whole days from one YYYY-MM-DD date to another (negative when `to` is earlier).
export function daysBetween(from, to) {
  const asDay = (text) => {
    const [y, m, d] = text.split("-").map(Number);
    return Date.UTC(y, m - 1, d) / 86400000;
  };
  return Math.round(asDay(to) - asDay(from));
}

// "2026-12-09" -> "9 Dec 2026"
export function prettyDate(text) {
  const [y, m, d] = text.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${d} ${months[m - 1]} ${y}`;
}

// Short label for chart axes. Under 10,000 rupees in full, above that compact: 12500 -> "12.5K".
export function axisRupees(rupeeValue) {
  if (rupeeValue < 10000) return whole.format(rupeeValue);
  if (rupeeValue < 100000) return `${+(rupeeValue / 1000).toFixed(1)}K`;
  return `${+(rupeeValue / 100000).toFixed(1)}L`;
}

// "2026-12-09" -> "9 Dec"
export function shortDate(text) {
  return prettyDate(text).split(" ").slice(0, 2).join(" ");
}

// "2026-12" -> "Dec" (or "Dec 2026" with { year: true })
export function monthName(text, { year = false } = {}) {
  const [y, m] = text.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return year ? `${months[m - 1]} ${y}` : months[m - 1];
}