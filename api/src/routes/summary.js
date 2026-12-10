const express = require("express");
const pool = require("../db");
const { requireAuth } = require("../middleware/auth");
const { wrap, badRequest } = require("../http");
const { toDate, monthRange, dateOut } = require("../money");
const { postToAnalytics, AnalyticsError } = require("../analytics");

const router = express.Router();
router.use(requireAuth);

// "2026-12" moved by a number of months, as { start } of that month.
function monthStartOffset(today, deltaMonths) {
  const [y, m] = today.split("-").map(Number);
  const index = y * 12 + (m - 1) + deltaMonths;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

// GET /api/summary?today=2026-12-08
// The browser sends its own local date, because the server may be in another time zone.
router.get(
  "/",
  wrap(async (req, res) => {
    const today = toDate(req.query.today);
    if (!today) return badRequest(res, { today: "Send today's date as YYYY-MM-DD." });

    const thisMonth = monthRange(today.slice(0, 7));
    const chartStart = monthStartOffset(today, -11); // 12 months of history

    const [user, incomes, bills, expenses, dues, savings] = await Promise.all([
      pool.query(
        `SELECT monthly_saving_target_paise, cover_overspend_from_savings
           FROM users WHERE id = $1`,
        [req.userId]
      ),
      pool.query(
        `SELECT amount_paise, received_on FROM incomes
          WHERE user_id = $1 AND received_on >= $2::date AND received_on < $3::date`,
        [req.userId, thisMonth.start, thisMonth.end]
      ),
      pool.query(`SELECT amount_paise, active FROM bills WHERE user_id = $1`, [req.userId]),
      pool.query(
        `SELECT amount_paise, category, spent_on, due_id FROM expenses
          WHERE user_id = $1 AND spent_on >= $2::date AND spent_on <= $3::date`,
        [req.userId, chartStart, today]
      ),
      pool.query(
        `SELECT id, title, amount_paise, due_on FROM dues
          WHERE user_id = $1 AND paid_at IS NULL`,
        [req.userId]
      ),
      pool.query(
        `SELECT COALESCE(SUM(CASE WHEN kind = 'deposit' THEN amount_paise ELSE -amount_paise END), 0) AS balance
           FROM savings_entries WHERE user_id = $1`,
        [req.userId]
      ),
    ]);

    const u = user.rows[0];
    const payload = {
      today,
      user: {
        monthlySavingTargetPaise: Number(u.monthly_saving_target_paise),
        coverOverspendFromSavings: u.cover_overspend_from_savings,
      },
      savingsBalancePaise: Number(savings.rows[0].balance),
      incomes: incomes.rows.map((r) => ({
        amountPaise: Number(r.amount_paise),
        receivedOn: dateOut(r.received_on),
      })),
      bills: bills.rows.map((r) => ({ amountPaise: Number(r.amount_paise), active: r.active })),
      expenses: expenses.rows.map((r) => ({
        amountPaise: Number(r.amount_paise),
        category: r.category,
        spentOn: dateOut(r.spent_on),
        isDue: r.due_id !== null && r.due_id !== undefined,
      })),
      dues: dues.rows.map((r) => ({
        id: r.id,
        title: r.title,
        amountPaise: Number(r.amount_paise),
        dueOn: dateOut(r.due_on),
        paid: false,
      })),
    };

    try {
      res.json(await postToAnalytics("/v1/summary", payload));
    } catch (err) {
      if (!(err instanceof AnalyticsError)) throw err;
      console.error("Summary failed:", err.message);
      res.status(502).json({ error: "The calculation service is not available. Please try again." });
    }
  })
);

module.exports = router;