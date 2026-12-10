const express = require("express");
const pool = require("../db");
const { requireAuth } = require("../middleware/auth");
const { wrap, badRequest } = require("../http");
const { monthRange, dateOut } = require("../money");

const router = express.Router();
router.use(requireAuth);

// GET /api/history?month=2026-12
// Everything that happened in one month, newest first: money received, spending, dues
// that were paid, and money put into or taken out of savings. Read only.
router.get(
  "/",
  wrap(async (req, res) => {
    const range = monthRange(req.query.month);
    if (!range) return badRequest(res, { month: "Use the format YYYY-MM." });
    const params = [req.userId, range.start, range.end];

    const [incomes, expenses, savings, fixed] = await Promise.all([
      pool.query(
        `SELECT id, amount_paise, kind, source, received_on, created_at FROM incomes
          WHERE user_id = $1 AND received_on >= $2::date AND received_on < $3::date`,
        params
      ),
      pool.query(
        `SELECT e.id, e.amount_paise, e.category, e.note, e.spent_on, e.created_at, e.due_id,
                d.title AS due_title
           FROM expenses e LEFT JOIN dues d ON d.id = e.due_id
          WHERE e.user_id = $1 AND e.spent_on >= $2::date AND e.spent_on < $3::date`,
        params
      ),
      pool.query(
        `SELECT id, amount_paise, kind, note, entry_on, created_at FROM savings_entries
          WHERE user_id = $1 AND entry_on >= $2::date AND entry_on < $3::date`,
        params
      ),
      pool.query(
        `SELECT (SELECT COALESCE(SUM(amount_paise), 0) FROM bills WHERE user_id = $1 AND active) AS bills,
                (SELECT monthly_saving_target_paise FROM users WHERE id = $1) AS target`,
        [req.userId]
      ),
    ]);

    // How much of each income went to clearing overspending. Same rule as the budget:
    // overspend = money spent beyond (income - bills - saving target), never more than spent.
    const fixedCosts = Number(fixed.rows[0].bills) + Number(fixed.rows[0].target);
    const overspend = (spent, income) => Math.max(0, Math.min(spent, spent + fixedCosts - income));
    const spentUpTo = (date) =>
      expenses.rows.filter((e) => dateOut(e.spent_on) <= date).reduce((n, e) => n + Number(e.amount_paise), 0);
    const coveredBy = new Map();
    let incomeSoFar = 0;
    [...incomes.rows]
      .sort((a, b) => {
        const da = dateOut(a.received_on);
        const db = dateOut(b.received_on);
        return da === db ? new Date(a.created_at) - new Date(b.created_at) || a.id - b.id : da < db ? -1 : 1;
      })
      .forEach((r) => {
        const spent = spentUpTo(dateOut(r.received_on));
        const amount = Number(r.amount_paise);
        coveredBy.set(r.id, overspend(spent, incomeSoFar) - overspend(spent, incomeSoFar + amount));
        incomeSoFar += amount;
      });

    const items = [
      ...incomes.rows.map((r) => ({
        key: `income-${r.id}`,
        type: "income",
        amountPaise: Number(r.amount_paise),
        title: r.source || (r.kind === "monthly" ? "Salary" : "Daily wage"),
        note: "",
        coveredPaise: coveredBy.get(r.id) || 0,
        date: dateOut(r.received_on),
        at: r.created_at,
      })),
      ...expenses.rows.map((r) => {
        const isDue = r.due_id !== null && r.due_id !== undefined;
        return {
          key: `expense-${r.id}`,
          type: isDue ? "due" : "expense",
          amountPaise: Number(r.amount_paise),
          title: isDue ? r.due_title || r.note || "Due" : r.category,
          note: isDue ? "" : r.note,
          date: dateOut(r.spent_on),
          at: r.created_at,
        };
      }),
      ...savings.rows.map((r) => ({
        key: `savings-${r.id}`,
        type: r.kind === "deposit" ? "savings_in" : "savings_out",
        amountPaise: Number(r.amount_paise),
        title: r.kind === "deposit" ? "Added to savings" : "Taken from savings",
        note: r.note,
        date: dateOut(r.entry_on),
        at: r.created_at,
      })),
    ];

    // Newest day first; within a day, the one added last comes first.
    items.sort((a, b) => (a.date === b.date ? new Date(b.at) - new Date(a.at) : a.date < b.date ? 1 : -1));
    res.json({
      month: req.query.month,
      items: items.slice(0, 1000).map(({ at, ...item }) => item),
    });
  })
);

module.exports = router;