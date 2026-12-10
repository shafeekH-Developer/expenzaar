const express = require("express");
const pool = require("../db");
const { requireAuth } = require("../middleware/auth");
const { wrap, badRequest, notFound, idParam } = require("../http");
const { toPaise, toDate, monthRange, dateOut, toText } = require("../money");

const router = express.Router();
router.use(requireAuth);

const COLUMNS = "id, amount_paise, category, note, spent_on";

function out(r) {
  return {
    id: r.id,
    amountPaise: Number(r.amount_paise),
    category: r.category,
    note: r.note,
    spentOn: dateOut(r.spent_on),
  };
}

function validate(b) {
  const amount = toPaise(b.amount);
  const category = toText(b.category, 40, { required: true });
  const note = toText(b.note, 200);
  const spentOn = toDate(b.spentOn);
  const errors = {};
  if (amount === null) errors.amount = "Enter an amount above 0 (up to 2 decimals).";
  if (category === null) errors.category = "Enter a category (up to 40 characters).";
  if (note === null) errors.note = "Keep the note under 200 characters.";
  if (spentOn === null) errors.spentOn = "Enter a valid date (YYYY-MM-DD).";
  return { errors, values: { amount, category: category && category.toLowerCase(), note, spentOn } };
}

// Payments made by marking a due as paid are managed on the Dues screen, so they are not
// listed here and cannot be edited or deleted here. (See GET /api/history for everything.)

// GET /api/expenses?month=2026-12   or   ?from=2026-12-01&to=2026-12-31   (both optional)
router.get(
  "/",
  wrap(async (req, res) => {
    let sql = `SELECT ${COLUMNS} FROM expenses WHERE user_id = $1 AND due_id IS NULL`;
    const params = [req.userId];
    const { month, from, to } = req.query;

    if (month !== undefined) {
      const range = monthRange(month);
      if (!range) return badRequest(res, { month: "Use the format YYYY-MM." });
      params.push(range.start, range.end);
      sql += " AND spent_on >= $2::date AND spent_on < $3::date";
    } else if (from !== undefined || to !== undefined) {
      const f = toDate(from);
      const t = toDate(to);
      if (!f || !t) return badRequest(res, { from: "Send both from and to as YYYY-MM-DD." });
      params.push(f, t);
      sql += " AND spent_on >= $2::date AND spent_on <= $3::date";
    }
    sql += " ORDER BY spent_on DESC, id DESC LIMIT 1000";
    const { rows } = await pool.query(sql, params);
    res.json({ expenses: rows.map(out) });
  })
);

// POST /api/expenses   { amount, category, note, spentOn }
router.post(
  "/",
  wrap(async (req, res) => {
    const { errors, values: v } = validate(req.body || {});
    if (Object.keys(errors).length) return badRequest(res, errors);
    const { rows } = await pool.query(
      `INSERT INTO expenses (user_id, amount_paise, category, note, spent_on)
       VALUES ($1, $2, $3, $4, $5::date) RETURNING ${COLUMNS}`,
      [req.userId, v.amount, v.category, v.note, v.spentOn]
    );
    res.status(201).json({ expense: out(rows[0]) });
  })
);

// PUT /api/expenses/:id   same body as POST
router.put(
  "/:id",
  wrap(async (req, res) => {
    const id = idParam(req);
    if (!id) return notFound(res);
    const { errors, values: v } = validate(req.body || {});
    if (Object.keys(errors).length) return badRequest(res, errors);
    const { rows } = await pool.query(
      `UPDATE expenses
          SET amount_paise = $3, category = $4, note = $5, spent_on = $6::date
        WHERE id = $1 AND user_id = $2 AND due_id IS NULL
        RETURNING ${COLUMNS}`,
      [id, req.userId, v.amount, v.category, v.note, v.spentOn]
    );
    if (!rows[0]) return notFound(res);
    res.json({ expense: out(rows[0]) });
  })
);

// DELETE /api/expenses/:id
router.delete(
  "/:id",
  wrap(async (req, res) => {
    const id = idParam(req);
    if (!id) return notFound(res);
    const { rowCount } = await pool.query("DELETE FROM expenses WHERE id = $1 AND user_id = $2 AND due_id IS NULL", [
      id,
      req.userId,
    ]);
    if (!rowCount) return notFound(res);
    res.json({ ok: true });
  })
);

module.exports = router;