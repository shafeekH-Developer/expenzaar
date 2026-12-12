const crypto = require("crypto");
const express = require("express");
const { wrap } = require("../http");
const pool = require("../db");
const { sendDueStatements } = require("../statementEmail");
const { validToken } = require("../unsubscribe");

const router = express.Router();

const sha = (text) => crypto.createHash("sha256").update(String(text)).digest();

let running = false;

// POST /api/jobs/send-statements  (mounted under /api)
// Called once a day by a scheduled GitHub Actions job (Render's free plan has no scheduler).
// Needs the secret in CRON_SECRET, sent in the X-Job-Key header.
router.post(
  "/jobs/send-statements",
  wrap(async (req, res) => {
    const secret = process.env.CRON_SECRET;
    if (!secret) return res.status(503).json({ error: "Scheduled jobs are not switched on." });
    if (!crypto.timingSafeEqual(sha(req.get("X-Job-Key") || ""), sha(secret))) {
      return res.status(401).json({ error: "Not allowed." });
    }
    if (running) return res.status(409).json({ error: "A run is already in progress." });

    running = true;
    try {
      res.json(await sendDueStatements());
    } finally {
      running = false;
    }
  })
);

// GET /api/unsubscribe?u=<user id>&t=<signed token>
// The "turn off" link at the bottom of every statement email.
router.get(
  "/unsubscribe",
  wrap(async (req, res) => {
    const id = Number(req.query.u);
    const ok = Number.isInteger(id) && id > 0 && validToken(id, req.query.t);
    if (ok) await pool.query("UPDATE users SET statement_email = FALSE WHERE id = $1", [id]);

    res
      .status(ok ? 200 : 400)
      .type("html")
      .send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Statement emails</title></head>
<body style="font-family:Arial,Helvetica,sans-serif;max-width:420px;margin:48px auto;padding:0 20px;color:#111">
<h2>${ok ? "Statement emails are off" : "This link does not work"}</h2>
<p>${
      ok
        ? "You will not get statement emails any more. You can turn them back on any time on the Statement page in Expenzaar."
        : "It may be incomplete or out of date. You can switch statement emails off on the Statement page in Expenzaar."
    }</p></body></html>`);
  })
);

module.exports = router;