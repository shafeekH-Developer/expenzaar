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

// PUT /api/dues/:id   same body as POST
router.put(
  "/:id",
  wrap(async (req, res) => {
    const id = idParam(req);
    if (!id) return notFound(res);
    const { errors, values: v } = validate(req.body || {});
    if (Object.keys(errors).length) return badRequest(res, errors);
    const { rows } = await pool.query(
      `UPDATE dues SET title = $3, amount_paise = $4, due_on = $5::date, note = $6
        WHERE id = $1 AND user_id = $2 RETURNING ${COLUMNS}`,
      [id, req.userId, v.title, v.amount, v.dueOn, v.note]
    );
    if (!rows[0]) return notFound(res);
    res.json({ due: out(rows[0]) });
  })
);

// POST /api/dues/:id/pay   and   POST /api/dues/:id/unpay
for (const [action, paid] of [["pay", true], ["unpay", false]]) {
  router.post(
    `/:id/${action}`,
    wrap(async (req, res) => {
      const id = idParam(req);
      if (!id) return notFound(res);
      const { rows } = await pool.query(
        `UPDATE dues SET paid_at = ${paid ? "now()" : "NULL"}
          WHERE id = $1 AND user_id = $2 RETURNING ${COLUMNS}`,
        [id, req.userId]
      );
      if (!rows[0]) return notFound(res);
      res.json({ due: out(rows[0]) });
    })
  );
}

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