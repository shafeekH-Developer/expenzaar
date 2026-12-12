const express = require("express");
const pool = require("../db");
const { requireAuth } = require("../middleware/auth");
const { wrap, badRequest } = require("../http");
const { toPaise } = require("../money");
const { USER_COLUMNS, SALARY_RANGES, publicUser } = require("../user");

const router = express.Router();
router.use(requireAuth);

// PATCH /api/settings
//   { monthlySavingTarget?, coverOverspendFromSavings?,
//     payType?: "monthly"|"daily", salaryRange?: key|null, statementDay?: 1..28, onboarded?: true,
//     statementEmail?: true|false }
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

    let payType = null;
    if (b.payType !== undefined) {
      if (b.payType !== "monthly" && b.payType !== "daily") errors.payType = "Choose monthly or daily.";
      else payType = b.payType;
    }

    // A salary range can be cleared by sending null. (The flag says "change it" even when null.)
    const rangeGiven = b.salaryRange !== undefined;
    let range = null;
    if (rangeGiven && b.salaryRange !== null) {
      if (typeof b.salaryRange !== "string" || !Object.hasOwn(SALARY_RANGES, b.salaryRange)) {
        errors.salaryRange = "Choose one of the ranges.";
      } else {
        range = b.salaryRange;
      }
    }

    let day = null;
    if (b.statementDay !== undefined) {
      if (!Number.isInteger(b.statementDay) || b.statementDay < 1 || b.statementDay > 28) {
        errors.statementDay = "Choose a day from 1 to 28.";
      } else {
        day = b.statementDay;
      }
    }

    let emailOn = null;
    if (b.statementEmail !== undefined) {
      if (typeof b.statementEmail !== "boolean") errors.statementEmail = "Send true or false.";
      else emailOn = b.statementEmail;
    }

    if (b.onboarded !== undefined && b.onboarded !== true) errors.onboarded = "Send true.";
    if (Object.keys(errors).length) return badRequest(res, errors);

    const { rows } = await pool.query(
      `UPDATE users
          SET monthly_saving_target_paise = COALESCE($2::bigint, monthly_saving_target_paise),
              cover_overspend_from_savings = COALESCE($3::boolean, cover_overspend_from_savings),
              pay_type = COALESCE($4::varchar, pay_type),
              salary_range = CASE WHEN $5::boolean THEN $6::varchar ELSE salary_range END,
              statement_day = COALESCE($7::smallint, statement_day),
              onboarded_at = CASE WHEN $8::boolean AND onboarded_at IS NULL THEN now() ELSE onboarded_at END,
              statement_email = COALESCE($9::boolean, statement_email)
        WHERE id = $1
        RETURNING ${USER_COLUMNS}`,
      [req.userId, target, cover, payType, rangeGiven, range, day, b.onboarded === true, emailOn]
    );
    res.json({ user: publicUser(rows[0]) });
  })
);

module.exports = router;