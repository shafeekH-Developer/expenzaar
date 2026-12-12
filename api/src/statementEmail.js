// The statement email: written here, sent once per period by the daily job.
const pool = require("./db");
const { sendMail, MailError } = require("./mailer");
const { AnalyticsError } = require("./analytics");
const { cycleMonth, cycleRange, daysIntoCycle, shiftMonth } = require("./cycle");
const { loadStatement } = require("./statementData");
const { tokenFor } = require("./unsubscribe");

const SEND_WINDOW_DAYS = 7; // a missed day is made up for during the first week of the new period
const MAX_PER_RUN = 250; // keeps one run well inside Brevo's free daily limit
const MAX_ANALYTICS_FAILURES = 3; // if the calculation service is down, stop instead of waiting for each person

const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// Today's date in India, whatever time zone the server is in.
function todayInIndia(now = new Date()) {
  return new Date(now.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

const money = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rupees = (paise) => `${paise < 0 ? "−" : ""}₹${money.format(Math.abs(paise) / 100)}`;

const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// "December 2026" for a calendar month, "13 Dec – 12 Jan 2027" for a pay cycle.
function periodTitle(startDate, endDate) {
  const [sy, sm, sd] = startDate.split("-").map(Number);
  const [ey, em, ed] = endDate.split("-").map(Number);
  if (sd === 1) return `${LONG[sm - 1]} ${sy}`;
  return `${sd} ${SHORT[sm - 1]} – ${ed} ${SHORT[em - 1]} ${ey}`;
}

function prettyDay(iso) {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${SHORT[m - 1]}`;
}

// Builds { subject, text, html } from the numbers Flask worked out.
function buildEmail({ name, statement: s, appUrl, month, unsubscribeUrl }) {
  const title = periodTitle(s.startDate, s.endDate);
  const first = String(name).trim().split(" ")[0] || "there";
  const link = `${appUrl}/statement?month=${month}`;

  const lines = [];
  lines.push([`Money received`, rupees(s.receivedPaise)]);
  lines.push([`Money spent`, rupees(s.spentPaise)]);
  lines.push([s.keptPaise >= 0 ? "Not spent" : "Spent more than received", rupees(Math.abs(s.keptPaise))]);
  lines.push([s.savedNetPaise >= 0 ? "Saved" : "Taken from savings", rupees(Math.abs(s.savedNetPaise))]);

  const top = s.categories.slice(0, 5);
  const notes = [];
  if (s.spentPaise > 0 && s.biggestDay) {
    notes.push(`Your biggest spending day was ${prettyDay(s.biggestDay.date)} (${rupees(s.biggestDay.totalPaise)}).`);
  }
  if (s.previousSpentPaise > 0 && s.spentChangePaise !== 0) {
    notes.push(
      `You spent ${rupees(Math.abs(s.spentChangePaise))} ${s.spentChangePaise > 0 ? "more" : "less"} than the period before.`
    );
  }

  const text = [
    `Hi ${first},`,
    "",
    `Your ${title} statement is ready.`,
    "",
    ...lines.map(([label, value]) => `${label}: ${value}`),
    ...(top.length
      ? ["", "Where the money went:", ...top.map((c) => `- ${c.category}: ${rupees(c.totalPaise)} (${Math.round(c.sharePercent)}%)`)]
      : []),
    ...(notes.length ? ["", ...notes] : []),
    "",
    `See the full statement: ${link}`,
    "",
    `You get this email because statement emails are on for your account. Turn them off: ${unsubscribeUrl}`,
  ].join("\n");

  const row = (label, value, strong) =>
    `<tr><td style="padding:6px 0;color:#555">${escapeHtml(label)}</td><td style="padding:6px 0;text-align:right;${strong ? "font-weight:700" : ""}">${escapeHtml(value)}</td></tr>`;

  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#111">
      <h2 style="margin:0 0 4px">Expenzaar</h2>
      <p style="margin:0 0 16px;color:#555">Hi ${escapeHtml(first)}, your ${escapeHtml(title)} statement is ready.</p>
      <table style="width:100%;border-collapse:collapse;margin:0 0 16px">
        ${lines.map(([l, v], i) => row(l, v, i === 2)).join("")}
      </table>
      ${
        top.length
          ? `<h3 style="margin:0 0 6px;font-size:16px">Where the money went</h3>
      <table style="width:100%;border-collapse:collapse;margin:0 0 16px">
        ${top.map((c) => row(c.category, `${rupees(c.totalPaise)} · ${Math.round(c.sharePercent)}%`)).join("")}
      </table>`
          : ""
      }
      ${notes.map((n) => `<p style="margin:0 0 8px">${escapeHtml(n)}</p>`).join("")}
      <p style="margin:20px 0"><a href="${escapeHtml(link)}" style="background:#111;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none">See the full statement</a></p>
      <p style="margin:24px 0 0;color:#777;font-size:12px">You get this email because statement emails are on for your account.
        <a href="${escapeHtml(unsubscribeUrl)}">Turn them off</a>.</p>
    </div>`;

  return { subject: `Your ${title} statement`, text, html };
}

// Emails the statement of the period that just ended to everyone it is due for. Safe to run as
// often as you like: each person gets each period's statement once, because the claim row in
// statement_emails is made before sending and is the only way to proceed.
async function sendDueStatements(today = todayInIndia()) {
  const appUrl = (process.env.APP_URL || process.env.CLIENT_ORIGIN || "http://localhost:5173").replace(/\/$/, "");
  const result = { today, checked: 0, sent: 0, noData: 0, failed: 0, stopped: false };

  const { rows: users } = await pool.query(
    `SELECT id, name, email, statement_day, created_at FROM users
      WHERE email_verified = TRUE AND onboarded_at IS NOT NULL AND statement_email = TRUE
      ORDER BY id`
  );

  let analyticsFailures = 0;
  for (const user of users) {
    const day = Number(user.statement_day);
    const current = cycleMonth(today, day);
    if (daysIntoCycle(today, current, day) >= SEND_WINDOW_DAYS) continue; // not the first week of a period
    const finished = shiftMonth(current, -1);

    // Nothing to send for a period that ended before the account existed.
    const joined = new Date(new Date(user.created_at).getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
    if (joined > cycleRange(finished, day).last) continue;

    if (result.sent + result.failed >= MAX_PER_RUN) {
      result.stopped = true;
      break;
    }
    result.checked += 1;

    // The claim: only one run can get this row, so two runs at once cannot send twice.
    const claim = await pool.query(
      `INSERT INTO statement_emails (user_id, period_month) VALUES ($1, $2)
       ON CONFLICT DO NOTHING RETURNING user_id`,
      [user.id, finished]
    );
    if (!claim.rowCount) continue;
    const release = () => pool.query("DELETE FROM statement_emails WHERE user_id = $1 AND period_month = $2", [user.id, finished]);

    try {
      const statement = await loadStatement(user.id, finished, day);
      if (!statement.hasData) {
        result.noData += 1; // nothing happened that period; the claim stays so it is not checked again
        continue;
      }
      analyticsFailures = 0;
      const mail = buildEmail({
        name: user.name,
        statement,
        appUrl,
        month: finished,
        unsubscribeUrl: `${appUrl}/api/unsubscribe?u=${user.id}&t=${tokenFor(user.id)}`,
      });
      await sendMail({ to: user.email, ...mail });
      result.sent += 1;
    } catch (err) {
      await release(); // so the next run tries again
      result.failed += 1;
      console.error(`Statement email for user ${user.id} failed:`, err.message);
      if (err instanceof AnalyticsError && ++analyticsFailures >= MAX_ANALYTICS_FAILURES) {
        result.stopped = true;
        break;
      }
      if (!(err instanceof AnalyticsError) && !(err instanceof MailError)) throw err;
    }
  }
  return result;
}

module.exports = { sendDueStatements, buildEmail, todayInIndia, periodTitle };