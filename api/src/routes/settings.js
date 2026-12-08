const express = require("express");
const pool = require("../db");
const { requireAuth } = require("../middleware/auth");
const { wrap, badRequest } = require("../http");
const { toPaise } = require("../money");

const router = express.Router();
router.use(requireAuth);

// PATCH /api/settings   { monthlySavingTarget?, coverOverspendFromSavings? }
router.patch(
  "/",
  wrap(async (req, res) => {
    const b = req.body || {};
    const errors = {};
    let target = null;
    let cover = null;

    if (b.monthlySavingTarget !== undefined) {
      target = toPaise(b.monthlySavingTarget, { allowZero: true });
      if (target === null) errors.monthlySavingTarget = "Enter an amount (0 or more, up to 2 decimals).";
    }
    if (b.coverOverspendFromSavings !== undefined) {
      if (typeof b.coverOverspendFromSavings !== "boolean") {
        errors.coverOverspendFromSavings = "Send true or false.";
      } else {
        cover = b.coverOverspendFromSavings;
      }
    }
    if (Object.keys(errors).length) return badRequest(res, errors);

    const { rows } = await pool.query(
      `UPDATE users
          SET monthly_saving_target_paise = COALESCE($2::bigint, monthly_saving_target_paise),
              cover_overspend_from_savings = COALESCE($3::boolean, cover_overspend_from_savings)
        WHERE id = $1
        RETURNING id, name, email, monthly_saving_target_paise, cover_overspend_from_savings`,
      [req.userId, target, cover]
    );
    const u = rows[0];
    res.json({
      user: {
        id: u.id,
        name: u.name,
        email: u.email,
        monthlySavingTargetPaise: Number(u.monthly_saving_target_paise),
        coverOverspendFromSavings: u.cover_overspend_from_savings,
      },
    });
  })
);

module.exports = router;