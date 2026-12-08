// Money is stored as whole paise (100 paise = 1 rupee), so there are no rounding errors.

// "499.50" or 499.5 -> 49950. Returns null if it is not a valid amount.
function toPaise(value, { allowZero = false } = {}) {
  if (typeof value === "number") value = String(value);
  if (typeof value !== "string") return null;
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!m) return null;
  const paise = Number(m[1]) * 100 + Number((m[2] || "").padEnd(2, "0"));
  if (paise === 0 && !allowZero) return null;
  return paise;
}

// "2026-12-08" -> "2026-12-08" if it is a real calendar date, otherwise null.
function toDate(value) {
  if (typeof value !== "string") return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 2000 || y > 2100) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  const real =
    dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
  return real ? value : null;
}

// "2026-12" -> { start: "2026-12-01", end: "2027-01-01" } (end is exclusive), or null.
function monthRange(value) {
  if (typeof value !== "string") return null;
  const m = /^(\d{4})-(\d{2})$/.exec(value);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12) return null;
  const ny = mo === 12 ? y + 1 : y;
  const nm = mo === 12 ? 1 : mo + 1;
  const pad = (n) => String(n).padStart(2, "0");
  return { start: `${y}-${pad(mo)}-01`, end: `${ny}-${pad(nm)}-01` };
}

// The database may give a DATE as text or as a Date object. Always return "YYYY-MM-DD".
function dateOut(value) {
  if (value instanceof Date) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  return String(value).slice(0, 10);
}

// Trimmed text with a length limit. Returns null if it is missing or too long.
function toText(value, max, { required = false } = {}) {
  const s = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (s.length === 0) return required ? null : "";
  return s.length <= max ? s : null;
}

module.exports = { toPaise, toDate, monthRange, dateOut, toText };