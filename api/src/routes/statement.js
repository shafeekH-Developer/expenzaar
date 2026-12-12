const express = require("express");
const pool = require("../db");
const { requireAuth } = require("../middleware/auth");
const { wrap, badRequest } = require("../http");
const { monthRange, dateOut } = require("../money");
const { cycleRange, shiftMonth } = require("../cycle");
const { postToAnalytics, AnalyticsError } = require("../analytics");

const router = express.Router();
router.use(requireAuth);

// GET /api/statement?month=2026-11
// One statement period: what came in, what went out, where it went. The period starts on the
// person's statement day in that month (the 13th: 13 November to 12 December). With day 1 it is
// the calendar month. Express collects the records, and the Flask analytics service calculates.
router.get(
  "/",
  wrap(async (req, res) => {
    const range = monthRange(req.query.month);
    if (!range) return badRequest(res, { month: "Use the format YYYY-MM." });

    const owner = await pool.query("SELECT statement_day FROM users WHERE id = $1", [req.userId]);
    const day = Number(owner.rows[0].statement_day);
    const cycle = cycleRange(req.query.month, day);
    // Month 2000-01 has no month before it, and monthRange refuses years under 2000.
    const beforeMonth = shiftMonth(req.query.month, -1);
    const before = monthRange(beforeMonth) ? cycleRange(beforeMonth, day) : cycle;
    const previousStart = before.start;
    const previousEnd = before === cycle ? cycle.start : before.end;

    const [incomes, expenses, savings, previous] = await Promise.all([
      pool.query(
        `SELECT amount_paise, received_on FROM incomes
          WHERE user_id = $1 AND received_on >= $2::date AND received_on < $3::date`,
        [req.userId, cycle.start, cycle.end]
      ),
      pool.query(
        `SELECT amount_paise, category, spent_on FROM expenses
          WHERE user_id = $1 AND spent_on >= $2::date AND spent_on < $3::date`,
        [req.userId, cycle.start, cycle.end]
      ),
      pool.query(
        `SELECT amount_paise, kind, entry_on FROM savings_entries
          WHERE user_id = $1 AND entry_on >= $2::date AND entry_on < $3::date`,
        [req.userId, cycle.start, cycle.end]
      ),
      pool.query(
        `SELECT COALESCE(SUM(amount_paise), 0) AS total FROM expenses
          WHERE user_id = $1 AND spent_on >= $2::date AND spent_on < $3::date`,
        [req.userId, previousStart, previousEnd]
      ),
    ]);

    const payload = {
      month: req.query.month,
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