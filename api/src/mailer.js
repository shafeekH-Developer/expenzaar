// Sends email through Brevo's HTTP API. (Render's free plan blocks normal SMTP, and an HTTP
// call works everywhere.) Without a key, mail is not sent: it is printed to the console while
// developing, and kept in `outbox` so tests can read it. In production a missing key is an error.

class MailError extends Error {}

const outbox = [];
const TIMEOUT_MS = 15 * 1000;

async function sendMail({ to, subject, text, html }) {
  const key = process.env.BREVO_API_KEY;

  if (!key) {
    if (process.env.NODE_ENV === "production") throw new MailError("BREVO_API_KEY is missing");
    outbox.push({ to, subject, text, html });
    if (process.env.NODE_ENV !== "test") {
      console.log(`\n[mail not sent: no BREVO_API_KEY] to ${to}\n${subject}\n${text}\n`);
    }
    return;
  }

  const fromEmail = process.env.MAIL_FROM_EMAIL;
  if (!fromEmail) throw new MailError("MAIL_FROM_EMAIL is missing");

  let res;
  try {
    res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": key, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sender: { name: process.env.MAIL_FROM_NAME || "Expenzaar", email: fromEmail },
        to: [{ email: to }],
        subject,
        textContent: text,
        htmlContent: html || `<p>${text.replace(/\n/g, "<br>")}</p>`,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    throw new MailError(`Could not reach Brevo (${err.name})`);
  }

  if (!res.ok) {
    // What Brevo says never contains the key, so it is safe to log.
    const body = await res.text().catch(() => "");
    throw new MailError(`Brevo replied ${res.status}: ${body.slice(0, 300)}`);
  }
}

module.exports = { sendMail, MailError, outbox };