jest.mock("../src/db", () => require("./helpers/db"));

const request = require("supertest");
const app = require("../src/app");
const pool = require("../src/db");
const { outbox, sendMail, MailError } = require("../src/mailer");
const { lastCode } = require("./helpers/users");

const good = { name: "Shafeek", email: "Shafeek@Example.com", password: "Passw0rd!long" };
const email = "shafeek@example.com";

const post = (path, body) => request(app).post(`/api/auth/${path}`).send(body);
const mailCount = (to) => outbox.filter((m) => m.to === to).length;
// Lets the next code be asked for right away (the real wait is one minute).
const skipCooldown = (to) =>
  pool.query("UPDATE email_codes SET created_at = created_at - interval '2 minutes' WHERE email = $1", [to]);

describe("registration", () => {
  test("creates an unconfirmed account, emails a code, and does not log in", async () => {
    const res = await post("register", good);
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ needsVerification: true, email });
    expect(res.headers["set-cookie"]).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toMatch(/password|hash/i);
    expect(mailCount(email)).toBe(1);
    expect(lastCode(email)).toMatch(/^\d{6}$/);
  });

  test("the code is stored only as a hash", async () => {
    const { rows } = await pool.query("SELECT code_hash FROM email_codes WHERE email = $1", [email]);
    expect(rows[0].code_hash).not.toContain(lastCode(email));
  });

  test("login before confirming is refused and sends a code (after the wait)", async () => {
    await skipCooldown(email);
    const res = await post("login", { email, password: good.password });
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ needsVerification: true, email });
    expect(res.headers["set-cookie"]).toBeUndefined();
    expect(mailCount(email)).toBe(2);
  });

  test("a wrong code is refused", async () => {
    const res = await post("verify-email", { email, code: "000000" });
    expect(res.status).toBe(400);
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  test("a code that is not 6 digits is refused", async () => {
    for (const code of ["12345", "abcdef", "1234567", "", null]) {
      expect((await post("verify-email", { email, code })).status).toBe(400);
    }
  });

  test("the right code confirms the email and logs in with an HTTP-only cookie", async () => {
    const res = await post("verify-email", { email, code: lastCode(email) });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ name: "Shafeek", email });
    const cookie = res.headers["set-cookie"].join(";");
    expect(cookie).toMatch(/et_token=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  test("a code works only once", async () => {
    const res = await post("verify-email", { email, code: lastCode(email) });
    expect(res.status).toBe(400);
  });

  test("refuses a second account with the same email, in any letter case", async () => {
    const res = await post("register", { ...good, email: "SHAFEEK@example.com" });
    expect(res.status).toBe(409);
    expect(res.body.fields.email).toBeDefined();
  });

  test.each([
    ["short password", { password: "Ab1" }, "password"],
    ["no number", { password: "onlyletters" }, "password"],
    ["no letter", { password: "12345678" }, "password"],
    ["too long for bcrypt", { password: "a1".repeat(40) }, "password"],
    ["bad email", { email: "not-an-email" }, "email"],
    ["empty name", { name: "   " }, "name"],
  ])("rejects %s", async (_label, change, field) => {
    const before = outbox.length;
    const res = await post("register", { ...good, email: "other@example.com", ...change });
    expect(res.status).toBe(400);
    expect(res.body.fields[field]).toBeDefined();
    expect(outbox.length).toBe(before);
  });

  test("rejects a body that is not an object of strings", async () => {
    const res = await post("register", { name: ["a"], email: { $ne: 1 }, password: 12345678 });
    expect(res.status).toBe(400);
  });
});

describe("codes: limits", () => {
  const who = "limits@example.com";
  const reg = { name: "L", email: who, password: "Passw0rd!long" };

  test("expired codes are refused", async () => {
    await post("register", reg);
    const code = lastCode(who);
    await pool.query("UPDATE email_codes SET expires_at = now() - interval '1 second' WHERE email = $1", [who]);
    expect((await post("verify-email", { email: who, code })).status).toBe(400);
  });

  test("a new code replaces the old one", async () => {
    await skipCooldown(who);
    const old = lastCode(who);
    await post("resend-code", { email: who });
    const fresh = lastCode(who);
    expect(fresh).not.toBe(old);
    expect((await post("verify-email", { email: who, code: old })).status).toBe(400);
  });

  test("asking again within a minute sends nothing", async () => {
    const before = mailCount(who);
    const res = await post("resend-code", { email: who });
    expect(res.status).toBe(200);
    expect(mailCount(who)).toBe(before);
  });

  test("five wrong guesses kill the code, even for the right one after that", async () => {
    await skipCooldown(who);
    await post("resend-code", { email: who });
    const code = lastCode(who);
    const wrong = code === "111111" ? "222222" : "111111";
    for (let i = 0; i < 5; i++) {
      expect((await post("verify-email", { email: who, code: wrong })).status).toBe(400);
    }
    expect((await post("verify-email", { email: who, code })).status).toBe(400);
  });

  test("at most five codes an hour", async () => {
    const other = "hourly@example.com";
    await post("register", { name: "H", email: other, password: "Passw0rd!long" });
    for (let i = 0; i < 6; i++) {
      await skipCooldown(other);
      await post("resend-code", { email: other });
    }
    expect(mailCount(other)).toBe(5);
  });

  test("a code for one email does not work for another", async () => {
    await post("register", { name: "A", email: "a1@example.com", password: "Passw0rd!long" });
    await post("register", { name: "B", email: "b1@example.com", password: "Passw0rd!long" });
    const res = await post("verify-email", { email: "b1@example.com", code: lastCode("a1@example.com") });
    expect(res.status).toBe(400);
  });

  test("registering again before confirming replaces the first attempt", async () => {
    const e = "again@example.com";
    await post("register", { name: "Old", email: e, password: "Passw0rd!old1" });
    await skipCooldown(e);
    const res = await post("register", { name: "New", email: e, password: "Passw0rd!new1" });
    expect(res.status).toBe(202);
    const ok = await post("verify-email", { email: e, code: lastCode(e) });
    expect(ok.body.user.name).toBe("New");
    expect((await post("login", { email: e, password: "Passw0rd!old1" })).status).toBe(401);
    expect((await post("login", { email: e, password: "Passw0rd!new1" })).status).toBe(200);
  });

  test("resend for an unknown email looks the same and sends nothing", async () => {
    const res = await post("resend-code", { email: "ghost@example.com" });
    expect(res.status).toBe(200);
    expect(mailCount("ghost@example.com")).toBe(0);
  });
});

describe("forgot and reset password", () => {
  test("an unknown email gets the normal answer and no mail", async () => {
    const res = await post("forgot-password", { email: "nobody@example.com" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(mailCount("nobody@example.com")).toBe(0);
  });

  test("an unconfirmed account gets no reset mail", async () => {
    await post("register", { name: "U", email: "unconf@example.com", password: "Passw0rd!long" });
    const before = mailCount("unconf@example.com");
    await post("forgot-password", { email: "unconf@example.com" });
    expect(mailCount("unconf@example.com")).toBe(before);
  });

  test("a bad email is refused", async () => {
    expect((await post("forgot-password", { email: "nope" })).status).toBe(400);
  });

  test("the emailed code sets a new password; the old one stops working", async () => {
    const res = await post("forgot-password", { email });
    expect(res.status).toBe(200);
    const code = lastCode(email);

    expect((await post("reset-password", { email, code: "000000", password: "NewPassw0rd!" })).status).toBe(400);
    expect((await post("reset-password", { email, code, password: "short" })).status).toBe(400);

    const ok = await post("reset-password", { email, code, password: "NewPassw0rd!" });
    expect(ok.status).toBe(200);
    expect(ok.headers["set-cookie"]).toBeUndefined();

    expect((await post("login", { email, password: good.password })).status).toBe(401);
    expect((await post("login", { email, password: "NewPassw0rd!" })).status).toBe(200);
    // single use
    expect((await post("reset-password", { email, code, password: "Another1Pass" })).status).toBe(400);
  });

  test("a register code cannot reset a password", async () => {
    const e = "mix@example.com";
    await post("register", { name: "M", email: e, password: "Passw0rd!long" });
    const res = await post("reset-password", { email: e, code: lastCode(e), password: "NewPassw0rd!" });
    expect(res.status).toBe(400);
  });
});

describe("login, session and logout", () => {
  test("logs in with the right password (email is not case sensitive)", async () => {
    const res = await post("login", { email: "SHAFEEK@example.com", password: "NewPassw0rd!" });
    expect(res.status).toBe(200);
    expect(res.headers["set-cookie"].join(";")).toMatch(/et_token=/);
  });

  test("gives the same message for a wrong password and an unknown email", async () => {
    const wrongPassword = await post("login", { email, password: "WrongPass1" });
    const unknownEmail = await post("login", { email: "nobody@example.com", password: "WrongPass1" });
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
  });

  test("/me needs a login", async () => {
    expect((await request(app).get("/api/auth/me")).status).toBe(401);
  });

  test("/me works with the cookie, and logout clears it", async () => {
    const agent = request.agent(app);
    await agent.post("/api/auth/login").send({ email, password: "NewPassw0rd!" });
    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(email);
    expect((await agent.post("/api/auth/logout")).status).toBe(200);
    expect((await agent.get("/api/auth/me")).status).toBe(401);
  });

  test("a forged or garbage token is refused", async () => {
    const res = await request(app).get("/api/auth/me").set("Cookie", "et_token=not.a.real.token");
    expect(res.status).toBe(401);
  });

  test("every data route refuses visitors who are not logged in", async () => {
    for (const path of ["incomes", "bills", "expenses", "savings", "dues"]) {
      const res = await request(app).get(`/api/${path}`);
      expect([path, res.status]).toEqual([path, 401]);
    }
    expect((await request(app).get("/api/summary?today=2026-12-09")).status).toBe(401);
    expect((await request(app).patch("/api/settings").send({})).status).toBe(401);
  });
});

describe("sending mail", () => {
  const realFetch = global.fetch;
  const saved = { ...process.env };
  afterEach(() => {
    global.fetch = realFetch;
    process.env = { ...saved };
  });

  test("sends the right request to Brevo", async () => {
    process.env.BREVO_API_KEY = "test-key";
    process.env.MAIL_FROM_EMAIL = "hello@example.com";
    global.fetch = jest.fn().mockResolvedValue({ ok: true });
    await sendMail({ to: "x@example.com", subject: "Hi", text: "Body" });
    const [url, opts] = global.fetch.mock.calls[0];
    expect(url).toBe("https://api.brevo.com/v3/smtp/email");
    expect(opts.headers["api-key"]).toBe("test-key");
    const body = JSON.parse(opts.body);
    expect(body).toMatchObject({
      sender: { name: "Expenzaar", email: "hello@example.com" },
      to: [{ email: "x@example.com" }],
      subject: "Hi",
      textContent: "Body",
    });
  });

  test("a Brevo error becomes a MailError", async () => {
    process.env.BREVO_API_KEY = "test-key";
    process.env.MAIL_FROM_EMAIL = "hello@example.com";
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 401, text: async () => "bad key" });
    await expect(sendMail({ to: "x@example.com", subject: "s", text: "t" })).rejects.toBeInstanceOf(MailError);
  });

  test("production without a key is an error, not a silent skip", async () => {
    delete process.env.BREVO_API_KEY;
    process.env.NODE_ENV = "production";
    await expect(sendMail({ to: "x@example.com", subject: "s", text: "t" })).rejects.toBeInstanceOf(MailError);
  });

  test("if the email cannot be sent, sign-up says so (502)", async () => {
    process.env.BREVO_API_KEY = "test-key";
    process.env.MAIL_FROM_EMAIL = "hello@example.com";
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500, text: async () => "" });
    const res = await post("register", { name: "F", email: "fail@example.com", password: "Passw0rd!long" });
    expect(res.status).toBe(502);
    expect(res.body.error).toMatch(/could not send/i);
  });
});