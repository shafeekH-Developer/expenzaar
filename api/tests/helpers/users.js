const request = require("supertest");
const { outbox } = require("../../src/mailer");

let counter = 0;

// The newest 6 digit code that was "emailed" to this address (tests keep mail in memory).
function lastCode(email) {
  const mail = [...outbox].reverse().find((m) => m.to === email);
  if (!mail) throw new Error(`no email was sent to ${email}`);
  return /\b(\d{6})\b/.exec(mail.text)[1];
}

// Registers a new user, confirms the email with the emailed code, and returns { agent, user }.
// The agent keeps the login cookie, so every call it makes is "from" that user.
async function signUp(app, name = "Test User") {
  counter += 1;
  const email = `user${counter}@example.com`;
  const agent = request.agent(app);
  const res = await agent
    .post("/api/auth/register")
    .send({ name, email, password: "Passw0rd!long" });
  if (res.status !== 202) throw new Error(`signUp failed: ${res.status} ${JSON.stringify(res.body)}`);
  const verified = await agent.post("/api/auth/verify-email").send({ email, code: lastCode(email) });
  if (verified.status !== 200) throw new Error(`verify failed: ${verified.status} ${JSON.stringify(verified.body)}`);
  return { agent, user: verified.body.user };
}

module.exports = { signUp, lastCode };