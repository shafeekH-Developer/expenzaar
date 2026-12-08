const express = require("express");
const pool = require("../db");
const { requireAuth } = require("../middleware/auth");
const { wrap, badRequest, notFound, idParam } = require("../http");
const { toPaise, toDate, monthRange, dateOut, toText } = require("../money");

const router = express.Router();
router.use(requireAuth);

const COLUMNS = "id, amount_paise, kind, source, received_on";

function out(r) {
  return {
    id: r.id,
    amountPaise: Number(r.amount_paise),
    kind: r.kind,
    source: r.source,
    receivedOn: dateOut(r.received_on),
  };
}

// GET /api/incomes?month=2026-12   (month is optional)
router.get(
  "/",
  wrap(async (req, res) => {
    let sql = `SELECT ${COLUMNS} FROM incomes WHERE user_id = $1`;
    const params = [req.userId];
    if (req.query.month !== undefined) {
      const range = monthRange(req.query.month);
      if (!range) return badRequest(res, { month: "Use the format YYYY-MM." });
      sql += " AND received_on >= $2::date AND received_on < $3::date";
      params.push(range.start, range.end);
    }
    sql += " ORDER BY received_on DESC, id DESC LIMIT 500";
    const { rows } = await pool.query(sql, params);
    res.json({ incomes: rows.map(out) });
  })
);

// POST /api/incomes   { amount, kind: "monthly" | "daily", source, receivedOn }
router.post(
  "/",
  wrap(async (req, res) => {
    const b = req.body || {};
    const amount = toPaise(b.amount);
    const receivedOn = toDate(b.receivedOn);
    const source = toText(b.source, 80);
    const errors = {};
    if (amount === null) errors.amount = "Enter an amount above 0 (up to 2 decimals).";
    if (b.kind !== "monthly" && b.kind !== "daily") errors.kind = "Choose monthly or daily.";
    if (receivedOn === null) errors.receivedOn = "Enter a valid date (YYYY-MM-DD).";
    if (source === null) errors.source = "Keep the source under 80 characters.";
    if (Object.keys(errors).length) return badRequest(res, errors);

    const { rows } = await pool.query(
      `INSERT INTO incomes (user_id, amount_paise, kind, source, received_on)
       VALUES ($1, $2, $3, $4, $5::date) RETURNING ${COLUMNS}`,
      [req.userId, amount, b.kind, source, receivedOn]
    );
    res.status(201).json({ income: out(rows[0]) });
  })
);

// DELETE /api/incomes/:id
router.delete(
  "/:id",
  wrap(async (req, res) => {
    const id = idParam(req);
    if (!id) return notFound(res);
    const { rowCount } = await pool.query("DELETE FROM incomes WHERE id = $1 AND user_id = $2", [
      id,
      req.userId,
    ]);
    if (!rowCount) return notFound(res);
    res.json({ ok: true });
  })
);

module.exports = router;