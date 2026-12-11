const express = require("express");
const pool = require("../db");
const { requireAuth } = require("../middleware/auth");
const { wrap, badRequest } = require("../http");
const { monthRange, dateOut } = require("../money");
const { postToAnalytics, AnalyticsError } = require("../analytics");

const router = express.Router();
router.use(requireAuth);

// "2026-01" and -1 -> "2025-12"
function monthBefore(month) {
  const [y, m] = month.split("-").map(Number);
  const index = y * 12 + (m - 1) - 1;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

// GET /api/statement?month=2026-11
// One month's statement: what came in, what went out, where it went. Express collects the
// records, and the Flask analytics service does the calculations.
router.get(
  "/",
  wrap(async (req, res) => {
    const range = monthRange(req.query.month);
    if (!range) return badRequest(res, { month: "Use the format YYYY-MM." });
    const before = monthRange(monthBefore(req.query.month));
    // Month 2000-01 has no month before it, and monthRange refuses years under 2000.
    const previousStart = before ? before.start : range.start;
    const previousEnd = before ? before.end : range.start;

    const [incomes, expenses, savings, previous] = await Promise.all([
      pool.query(
        `SELECT amount_paise, received_on FROM incomes
          WHERE user_id = $1 AND received_on >= $2::date AND received_on < $3::date`,
        [req.userId, range.start, range.end]
      ),
      pool.query(
        `SELECT amount_paise, category, spent_on FROM expenses
          WHERE user_id = $1 AND spent_on >= $2::date AND spent_on < $3::date`,
        [req.userId, range.start, range.end]
      ),
      pool.query(
        `SELECT amount_paise, kind, entry_on FROM savings_entries
          WHERE user_id = $1 AND entry_on >= $2::date AND entry_on < $3::date`,
        [req.userId, range.start, range.end]
      ),
      pool.query(
        `SELECT COALESCE(SUM(amount_paise), 0) AS total FROM expenses
          WHERE user_id = $1 AND spent_on >= $2::date AND spent_on < $3::date`,
        [req.userId, previousStart, previousEnd]
      ),
    ]);

    const payload = {
      month: req.query.month,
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
    };

    try {
      res.json(await postToAnalytics("/v1/statement", payload));
    } catch (err) {
      if (!(err instanceof AnalyticsError)) throw err;
      console.error("Statement failed:", err.message);
      res.status(502).json({ error: "The calculation service is not available. Please try again." });
    }
  })
);

module.exports = router;