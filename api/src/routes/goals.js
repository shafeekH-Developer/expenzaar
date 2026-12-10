const express = require("express");
const pool = require("../db");
const { requireAuth } = require("../middleware/auth");
const { wrap, badRequest, notFound, idParam } = require("../http");
const { toPaise, toDate, dateOut, toText } = require("../money");

const router = express.Router();
router.use(requireAuth);

const COLUMNS = "id, name, price_paise, position, bought_on";

// "reserved" is the part of the savings that is already covering this month's overspending.
// The website sends it (from the budget), so that money is not counted for a goal too.
function reservedFrom(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 && n < 10 ** 13 ? n : 0;
}

// Savings fill the goals one after another, in position order: the first goal is filled
// first, and what is left goes to the next one.
function fill(goals, availablePaise, monthlyTargetPaise) {
  let left = Math.max(0, availablePaise);
  return goals.map((g) => {
    const price = Number(g.price_paise);
    if (g.bought_on) {
      return {
        id: g.id,
        name: g.name,
        pricePaise: price,
        savedPaise: price,
        neededPaise: 0,
        funded: true,
        monthsToGo: 0,
        bought: true,
        boughtOn: dateOut(g.bought_on),
      };
    }
    const saved = Math.min(price, left);
    left -= saved;
    const needed = price - saved;
    return {
      id: g.id,
      name: g.name,
      pricePaise: price,
      savedPaise: saved,
      neededPaise: needed,
      funded: needed === 0,
      // About how many months of the monthly saving target it would take. null = no target set.
      monthsToGo: needed === 0 ? 0 : monthlyTargetPaise > 0 ? Math.ceil(needed / monthlyTargetPaise) : null,
      bought: false,
      boughtOn: null,
    };
  });
}

async function balanceOf(db, userId) {
  const { rows } = await db.query(
    `SELECT COALESCE(SUM(CASE WHEN kind = 'deposit' THEN amount_paise ELSE -amount_paise END), 0) AS balance
       FROM savings_entries WHERE user_id = $1`,
    [userId]
  );
  return Number(rows[0].balance);
}

async function overview(db, userId, reserved) {
  const [balance, goals, user] = await Promise.all([
    balanceOf(db, userId),
    db.query(`SELECT ${COLUMNS} FROM goals WHERE user_id = $1 ORDER BY position, id`, [userId]),
    db.query("SELECT monthly_saving_target_paise AS target FROM users WHERE id = $1", [userId]),
  ]);
  const target = Number(user.rows[0].target);
  const available = Math.max(0, balance - reserved);
  const open = goals.rows.filter((g) => !g.bought_on);
  const bought = goals.rows.filter((g) => g.bought_on);
  return {
    balancePaise: balance,
    availablePaise: available,
    monthlySavingTargetPaise: target,
    goals: fill(open, available, target),
    bought: fill(bought, available, target).reverse(),
  };
}

function validate(b) {
  const name = toText(b.name, 80, { required: true });
  const price = toPaise(b.price);
  const errors = {};
  if (name === null) errors.name = "Enter a name (up to 80 characters).";
  if (price === null) errors.price = "Enter a price above 0 (up to 2 decimals).";
  return { errors, values: { name, price } };
}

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

// GET /api/goals?reserved=<paise>
router.get(
  "/",
  wrap(async (req, res) => {
    res.json(await overview(pool, req.userId, reservedFrom(req.query.reserved)));
  })
);

// POST /api/goals   { name, price }
router.post(
  "/",
  wrap(async (req, res) => {
    const { errors, values: v } = validate(req.body || {});
    if (Object.keys(errors).length) return badRequest(res, errors);
    const { rows } = await pool.query(
      `INSERT INTO goals (user_id, name, price_paise, position)
       VALUES ($1, $2, $3, COALESCE((SELECT MAX(position) FROM goals WHERE user_id = $1), 0) + 1)
       RETURNING ${COLUMNS}`,
      [req.userId, v.name, v.price]
    );
    res.status(201).json({ id: rows[0].id });
  })
);

// PUT /api/goals/:id   { name, price }   (a bought goal cannot be changed)
router.put(
  "/:id",
  wrap(async (req, res) => {
    const id = idParam(req);
    if (!id) return notFound(res);
    const { errors, values: v } = validate(req.body || {});
    if (Object.keys(errors).length) return badRequest(res, errors);
    const { rowCount } = await pool.query(
      `UPDATE goals SET name = $3, price_paise = $4
        WHERE id = $1 AND user_id = $2 AND bought_on IS NULL`,
      [id, req.userId, v.name, v.price]
    );
    if (!rowCount) return notFound(res);
    res.json({ ok: true });
  })
);

// POST /api/goals/:id/move   { direction: "up" | "down" }   changes which goal is filled first
router.post(
  "/:id/move",
  wrap(async (req, res) => {
    const id = idParam(req);
    if (!id) return notFound(res);
    const direction = (req.body || {}).direction;
    if (direction !== "up" && direction !== "down") {
      return badRequest(res, { direction: "Use up or down." });
    }
    const found = await inTransaction(async (client) => {
      const { rows } = await client.query(
        "SELECT id, position FROM goals WHERE user_id = $1 AND bought_on IS NULL ORDER BY position, id",
        [req.userId]
      );
      const index = rows.findIndex((r) => r.id === id);
      if (index === -1) return false;
      const other = rows[direction === "up" ? index - 1 : index + 1];
      if (other) {
        // Swap by giving each the other's place (ties cannot happen: positions are unique per user).
        await client.query("UPDATE goals SET position = $2 WHERE id = $1", [rows[index].id, other.position]);
        await client.query("UPDATE goals SET position = $2 WHERE id = $1", [other.id, rows[index].position]);
      }
      return true;
    });
    if (!found) return notFound(res);
    res.json({ ok: true });
  })
);

// POST /api/goals/:id/buy   { boughtOn: "YYYY-MM-DD", reserved }
// Only when savings fully cover the goal. Its price is then taken out of savings.
router.post(
  "/:id/buy",
  wrap(async (req, res) => {
    const id = idParam(req);
    if (!id) return notFound(res);
    const body = req.body || {};
    const boughtOn = body.boughtOn === undefined ? new Date().toISOString().slice(0, 10) : toDate(body.boughtOn);
    if (!boughtOn) return badRequest(res, { boughtOn: "Use the format YYYY-MM-DD." });
    const reserved = reservedFrom(body.reserved);

    const result = await inTransaction(async (client) => {
      const state = await overview(client, req.userId, reserved);
      const goal = state.goals.find((g) => g.id === id);
      if (!goal) return { status: 404 };
      if (!goal.funded) return { status: 400, needed: goal.neededPaise };

      const done = await client.query(
        "UPDATE goals SET bought_on = $3::date WHERE id = $1 AND user_id = $2 AND bought_on IS NULL",
        [id, req.userId, boughtOn]
      );
      if (!done.rowCount) return { status: 404 };
      await client.query(
        `INSERT INTO savings_entries (user_id, amount_paise, kind, note, entry_on)
         VALUES ($1, $2, 'withdraw', $3, $4::date)`,
        [req.userId, goal.pricePaise, `Bought: ${goal.name}`.slice(0, 200), boughtOn]
      );
      return { status: 200 };
    });

    if (result.status === 404) return notFound(res);
    if (result.status === 400) {
      return res.status(400).json({ error: "Your savings do not cover this goal yet.", neededPaise: result.needed });
    }
    res.json(await overview(pool, req.userId, reserved));
  })
);

// DELETE /api/goals/:id   (a goal that was bought keeps its savings entry)
router.delete(
  "/:id",
  wrap(async (req, res) => {
    const id = idParam(req);
    if (!id) return notFound(res);
    const { rowCount } = await pool.query("DELETE FROM goals WHERE id = $1 AND user_id = $2", [id, req.userId]);
    if (!rowCount) return notFound(res);
    res.json({ ok: true });
  })
);

module.exports = router;