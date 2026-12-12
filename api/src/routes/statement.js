const express = require("express");
const pool = require("../db");
const { requireAuth } = require("../middleware/auth");
const { wrap, badRequest } = require("../http");
const { monthRange } = require("../money");
const { AnalyticsError } = require("../analytics");
const { loadStatement } = require("../statementData");

const router = express.Router();
router.use(requireAuth);

// GET /api/statement?month=2026-11
// One statement period: what came in, what went out, where it went. The period starts on the
// person's statement day in that month (the 13th: 13 November to 12 December). With day 1 it is
// the calendar month. Express collects the records, and the Flask analytics service calculates.
router.get(
  "/",
  wrap(async (req, res) => {
    if (!monthRange(req.query.month)) return badRequest(res, { month: "Use the format YYYY-MM." });

    const owner = await pool.query("SELECT statement_day FROM users WHERE id = $1", [req.userId]);
    const day = Number(owner.rows[0].statement_day);

    try {
      res.json(await loadStatement(req.userId, req.query.month, day));
    } catch (err) {
      if (!(err instanceof AnalyticsError)) throw err;
      console.error("Statement failed:", err.message);
      res.status(502).json({ error: "The calculation service is not available. Please try again." });
    }
  })
);

module.exports = router;