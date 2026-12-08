const express = require("express");
const pool = require("../db");
const { requireAuth } = require("../middleware/auth");
const { wrap, badRequest, notFound, idParam } = require("../http");
const { toPaise, toText } = require("../money");

const router = express.Router();
router.use(requireAuth);

const COLUMNS = "id, name, category, amount_paise, due_day, active";

function out(r) {
  return {
    id: r.id,
    name: r.name,
    category: r.category,
    amountPaise: Number(r.amount_paise),
    dueDay: r.due_day,
    active: r.active,
  };
}

function validate(b) {
  const name = toText(b.name, 80, { required: true });
  const category = toText(b.category, 40) || "other";
  const amount = toPaise(b.amount);
  const dueDay = Number(b.dueDay);
  const errors = {};
  if (name === null) errors.name = "Enter a name (up to 80 characters).";
  if (category === null) errors.category = "Keep the category under 40 characters.";
  if (amount === null) errors.amount = "Enter an amount above 0 (up to 2 decimals).";
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
    errors.dueDay = "Enter a day of the month from 1 to 31.";
  }
  const active = typeof b.active === "boolean" ? b.active : null;
  return { errors, values: { name, category: category && category.toLowerCase(), amount, dueDay, active } };
}

// GET /api/bills
router.get(
  "/",
  wrap(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT ${COLUMNS} FROM bills WHERE user_id = $1 ORDER BY due_day, id`,
      [req.userId]
    );
    res.json({ bills: rows.map(out) });
  })
);

// POST /api/bills   { name, category, amount, dueDay }
router.post(
  "/",
  wrap(async (req, res) => {
    const { errors, values: v } = validate(req.body || {});
    if (Object.keys(errors).length) return badRequest(res, errors);
    const { rows } = await pool.query(
      `INSERT INTO bills (user_id, name, category, amount_paise, due_day, active)
       VALUES ($1, $2, $3, $4, $5, COALESCE($6, TRUE)) RETURNING ${COLUMNS}`,
      [req.userId, v.name, v.category, v.amount, v.dueDay, v.active]
    );
    res.status(201).json({ bill: out(rows[0]) });
  })
);

// PUT /api/bills/:id   same body as POST; "active": false pauses a bill
router.put(
  "/:id",
  wrap(async (req, res) => {
    const id = idParam(req);
    if (!id) return notFound(res);
    const { errors, values: v } = validate(req.body || {});
    if (Object.keys(errors).length) return badRequest(res, errors);
    const { rows } = await pool.query(
      `UPDATE bills
          SET name = $3, category = $4, amount_paise = $5, due_day = $6,
              active = COALESCE($7, active)
        WHERE id = $1 AND user_id = $2
        RETURNING ${COLUMNS}`,
      [id, req.userId, v.name, v.category, v.amount, v.dueDay, v.active]
    );
    if (!rows[0]) return notFound(res);
    res.json({ bill: out(rows[0]) });
  })
);

// DELETE /api/bills/:id
router.delete(
  "/:id",
  wrap(async (req, res) => {
    const id = idParam(req);
    if (!id) return notFound(res);
    const { rowCount } = await pool.query("DELETE FROM bills WHERE id = $1 AND user_id = $2", [
      id,
      req.userId,
    ]);
    if (!rowCount) return notFound(res);
    res.json({ ok: true });
  })
);

module.exports = router;