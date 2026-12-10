const express = require("express");
const pool = require("../db");
const { requireAuth } = require("../middleware/auth");
const { wrap, badRequest, notFound, idParam } = require("../http");
const { toPaise, toDate, dateOut, toText } = require("../money");

const router = express.Router();
router.use(requireAuth);

const COLUMNS = "id, title, amount_paise, due_on, paid_at, note";

function out(r) {
  return {
    id: r.id,
    title: r.title,
    amountPaise: Number(r.amount_paise),
    dueOn: dateOut(r.due_on),
    paid: r.paid_at !== null && r.paid_at !== undefined,
    note: r.note,
  };
}

function validate(b) {
  const title = toText(b.title, 100, { required: true });
  const amount = toPaise(b.amount);
  const dueOn = toDate(b.dueOn);
  const note = toText(b.note, 200);
  const errors = {};
  if (title === null) errors.title = "Enter a title (up to 100 characters).";
  if (amount === null) errors.amount = "Enter an amount above 0 (up to 2 decimals).";
  if (dueOn === null) errors.dueOn = "Enter a valid date (YYYY-MM-DD).";
  if (note === null) errors.note = "Keep the note under 200 characters.";
  return { errors, values: { title, amount, dueOn, note } };
}

// GET /api/dues   unpaid first, soonest due date first
router.get(
  "/",
  wrap(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT ${COLUMNS} FROM dues WHERE user_id = $1
        ORDER BY (paid_at IS NOT NULL), due_on, id LIMIT 500`,
      [req.userId]
    );
    res.json({ dues: rows.map(out) });
  })
);

// POST /api/dues   { title, amount, dueOn, note }
router.post(
  "/",
  wrap(async (req, res) => {
    const { errors, values: v } = validate(req.body || {});
    if (Object.keys(errors).length) return badRequest(res, errors);
    const { rows } = await pool.query(
      `INSERT INTO dues (user_id, title, amount_paise, due_on, note)
       VALUES ($1, $2, $3, $4::date, $5) RETURNING ${COLUMNS}`,
      [req.userId, v.title, v.amount, v.dueOn, v.note]
    );
    res.status(201).json({ due: out(rows[0]) });
  })
);

// Runs several queries as one unit: all of them happen, or none of them.
async function inTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// PUT /api/dues/:id   same body as POST
// If the due is already paid, the expense made by paying it follows the new amount.
router.put(
  "/:id",
  wrap(async (req, res) => {
    const id = idParam(req);
    if (!id) return notFound(res);
    const { errors, values: v } = validate(req.body || {});
    if (Object.keys(errors).length) return badRequest(res, errors);
    const due = await inTransaction(async (client) => {
      const { rows } = await client.query(
        `UPDATE dues SET title = $3, amount_paise = $4, due_on = $5::date, note = $6
          WHERE id = $1 AND user_id = $2 RETURNING ${COLUMNS}`,
        [id, req.userId, v.title, v.amount, v.dueOn, v.note]
      );
      if (rows[0] && rows[0].paid_at) {
        await client.query(
          `UPDATE expenses SET amount_paise = $3, note = $4
            WHERE due_id = $1 AND user_id = $2`,
          [id, req.userId, v.amount, v.title]
        );
      }
      return rows[0];
    });
    if (!due) return notFound(res);
    res.json({ due: out(due) });
  })
);

// POST /api/dues/:id/pay   { paidOn: "YYYY-MM-DD" }  (the date on the person's phone)
// Marks the due paid and records the payment as an expense (category "dues"), so it comes
// out of this month's money. If that money is not enough, the budget takes the rest from
// savings, the same way as any other overspending. Paying twice does not charge twice.
router.post(
  "/:id/pay",
  wrap(async (req, res) => {
    const id = idParam(req);
    if (!id) return notFound(res);

    const body = req.body || {};
    const paidOn = body.paidOn === undefined ? new Date().toISOString().slice(0, 10) : toDate(body.paidOn);
    if (!paidOn) return badRequest(res, { paidOn: "Use the format YYYY-MM-DD." });

    const due = await inTransaction(async (client) => {
      const { rows } = await client.query(
        `UPDATE dues SET paid_at = now()
          WHERE id = $1 AND user_id = $2 AND paid_at IS NULL RETURNING ${COLUMNS}`,
        [id, req.userId]
      );
      if (rows[0]) {
        await client.query(
          `INSERT INTO expenses (user_id, amount_paise, category, note, spent_on, due_id)
           VALUES ($1, $2, 'dues', $3, $4::date, $5)`,
          [req.userId, rows[0].amount_paise, rows[0].title, paidOn, id]
        );
        return rows[0];
      }
      // Already paid (or not this user's): show the current state without charging again.
      const current = await client.query(`SELECT ${COLUMNS} FROM dues WHERE id = $1 AND user_id = $2`, [
        id,
        req.userId,
      ]);
      return current.rows[0];
    });

    if (!due) return notFound(res);
    res.json({ due: out(due) });
  })
);

// POST /api/dues/:id/unpay   marks it unpaid and takes the payment away again.
router.post(
  "/:id/unpay",
  wrap(async (req, res) => {
    const id = idParam(req);
    if (!id) return notFound(res);

    const due = await inTransaction(async (client) => {
      const { rows } = await client.query(
        `UPDATE dues SET paid_at = NULL WHERE id = $1 AND user_id = $2 RETURNING ${COLUMNS}`,
        [id, req.userId]
      );
      if (rows[0]) {
        await client.query("DELETE FROM expenses WHERE due_id = $1 AND user_id = $2", [id, req.userId]);
      }
      return rows[0];
    });

    if (!due) return notFound(res);
    res.json({ due: out(due) });
  })
);

// DELETE /api/dues/:id
router.delete(
  "/:id",
  wrap(async (req, res) => {
    const id = idParam(req);
    if (!id) return notFound(res);
    const { rowCount } = await pool.query("DELETE FROM dues WHERE id = $1 AND user_id = $2", [
      id,
      req.userId,
    ]);
    if (!rowCount) return notFound(res);
    res.json({ ok: true });
  })
);

module.exports = router;