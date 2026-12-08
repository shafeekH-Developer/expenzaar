const express = require("express");
const pool = require("../db");
const { requireAuth } = require("../middleware/auth");
const { wrap, badRequest, notFound, idParam } = require("../http");
const { toPaise, toDate, dateOut, toText } = require("../money");

const router = express.Router();
router.use(requireAuth);

const COLUMNS = "id, amount_paise, kind, note, entry_on";

function out(r) {
  return {
    id: r.id,
    amountPaise: Number(r.amount_paise),
    kind: r.kind,
    note: r.note,
    entryOn: dateOut(r.entry_on),
  };
}

async function balanceOf(userId) {
  const { rows } = await pool.query(
    `SELECT COALESCE(SUM(CASE WHEN kind = 'deposit' THEN amount_paise ELSE -amount_paise END), 0) AS balance
       FROM savings_entries WHERE user_id = $1`,
    [userId]
  );
  return Number(rows[0].balance);
}

// GET /api/savings  -> the entries plus the current balance
router.get(
  "/",
  wrap(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT ${COLUMNS} FROM savings_entries WHERE user_id = $1
        ORDER BY entry_on DESC, id DESC LIMIT 500`,
      [req.userId]
    );
    res.json({ balancePaise: await balanceOf(req.userId), entries: rows.map(out) });
  })
);

// POST /api/savings   { amount, kind: "deposit" | "withdraw", note, entryOn }
router.post(
  "/",
  wrap(async (req, res) => {
    const b = req.body || {};
    const amount = toPaise(b.amount);
    const entryOn = toDate(b.entryOn);
    const note = toText(b.note, 200);
    const errors = {};
    if (amount === null) errors.amount = "Enter an amount above 0 (up to 2 decimals).";
    if (b.kind !== "deposit" && b.kind !== "withdraw") errors.kind = "Choose deposit or withdraw.";
    if (entryOn === null) errors.entryOn = "Enter a valid date (YYYY-MM-DD).";
    if (note === null) errors.note = "Keep the note under 200 characters.";
    if (Object.keys(errors).length) return badRequest(res, errors);

    if (b.kind === "withdraw" && amount > (await balanceOf(req.userId))) {
      return badRequest(res, { amount: "You cannot withdraw more than your savings balance." });
    }

    const { rows } = await pool.query(
      `INSERT INTO savings_entries (user_id, amount_paise, kind, note, entry_on)
       VALUES ($1, $2, $3, $4, $5::date) RETURNING ${COLUMNS}`,
      [req.userId, amount, b.kind, note, entryOn]
    );
    res.status(201).json({ entry: out(rows[0]), balancePaise: await balanceOf(req.userId) });
  })
);

// DELETE /api/savings/:id
router.delete(
  "/:id",
  wrap(async (req, res) => {
    const id = idParam(req);
    if (!id) return notFound(res);
    const { rowCount } = await pool.query(
      "DELETE FROM savings_entries WHERE id = $1 AND user_id = $2",
      [id, req.userId]
    );
    if (!rowCount) return notFound(res);
    res.json({ ok: true, balancePaise: await balanceOf(req.userId) });
  })
);

module.exports = router;