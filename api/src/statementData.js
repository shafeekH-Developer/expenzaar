// Collects one person's records for one statement period and has the Flask service work out the
// statement. Used by the Statement page and by the statement emails, so both show the same numbers.
const pool = require("./db");
const { monthRange, dateOut } = require("./money");
const { cycleRange, shiftMonth } = require("./cycle");
const { postToAnalytics } = require("./analytics");

// month is the month the period starts in ("2026-12"); day is the person's statement day.
// Throws AnalyticsError if the calculation service cannot be reached.
async function loadStatement(userId, month, day) {
  const cycle = cycleRange(month, day);
  // Month 2000-01 has no month before it, and monthRange refuses years under 2000.
  const beforeMonth = shiftMonth(month, -1);
  const before = monthRange(beforeMonth) ? cycleRange(beforeMonth, day) : cycle;
  const previousStart = before.start;
  const previousEnd = before === cycle ? cycle.start : before.end;

  const [incomes, expenses, savings, previous] = await Promise.all([
    pool.query(
      `SELECT amount_paise, received_on FROM incomes
        WHERE user_id = $1 AND received_on >= $2::date AND received_on < $3::date`,
      [userId, cycle.start, cycle.end]
    ),
    pool.query(
      `SELECT amount_paise, category, spent_on FROM expenses
        WHERE user_id = $1 AND spent_on >= $2::date AND spent_on < $3::date`,
      [userId, cycle.start, cycle.end]
    ),
    pool.query(
      `SELECT amount_paise, kind, entry_on FROM savings_entries
        WHERE user_id = $1 AND entry_on >= $2::date AND entry_on < $3::date`,
      [userId, cycle.start, cycle.end]
    ),
    pool.query(
      `SELECT COALESCE(SUM(amount_paise), 0) AS total FROM expenses
        WHERE user_id = $1 AND spent_on >= $2::date AND spent_on < $3::date`,
      [userId, previousStart, previousEnd]
    ),
  ]);

  return postToAnalytics("/v1/statement", {
    month,
    start: cycle.start,
    end: cycle.last,
    previousSpentPaise: Number(previous.rows[0].total),
    incomes: incomes.rows.map((r) => ({ amountPaise: Number(r.amount_paise), receivedOn: dateOut(r.received_on) })),
    expenses: expenses.rows.map((r) => ({
      amountPaise: Number(r.amount_paise),
      category: r.category,
      spentOn: dateOut(r.spent_on),
    })),
    savings: savings.rows.map((r) => ({
      amountPaise: Number(r.amount_paise),
      kind: r.kind,
      entryOn: dateOut(r.entry_on),
    })),
  });
}

module.exports = { loadStatement };