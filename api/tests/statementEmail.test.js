jest.mock("../src/db", () => require("./helpers/db"));

const request = require("supertest");
const app = require("../src/app");
const pool = require("../src/db");
const { outbox } = require("../src/mailer");
const { sendDueStatements, buildEmail, todayInIndia } = require("../src/statementEmail");
const { signUp } = require("./helpers/users");

// What the Flask service would answer for the period 13 Dec - 12 Jan.
const FLASK = {
  month: "2026-12",
  startDate: "2026-12-13",
  endDate: "2027-01-12",
  hasData: true,
  receivedPaise: 3000000,
  spentPaise: 100000,
  keptPaise: 2900000,
  savedNetPaise: 50000,
  categories: [
    { category: "food", totalPaise: 80000, sharePercent: 80 },
    { category: "<b>x</b>", totalPaise: 20000, sharePercent: 20 },
  ],
  biggestDay: { date: "2026-12-20", totalPaise: 60000 },
  previousSpentPaise: 50000,
  spentChangePaise: 50000,
};

const realFetch = global.fetch;
const savedEnv = { ...process.env };
let flaskCalls;
afterEach(() => {
  global.fetch = realFetch;
  process.env = { ...savedEnv };
});

// Fake Flask (and Brevo, when a key is set).
function fake({ flask = FLASK, flaskDown = false, brevoOk = true } = {}) {
  flaskCalls = [];
  global.fetch = jest.fn(async (url, options) => {
    if (String(url).includes("brevo")) return { ok: brevoOk, status: brevoOk ? 201 : 500, text: async () => "" };
    flaskCalls.push(JSON.parse(options.body));
    if (flaskDown) throw new Error("connect ECONNREFUSED");
    return { ok: true, status: 200, json: async () => flask };
  });
}

// A confirmed, onboarded user who joined in October.
async function person({ day = 13, answered = true, emailOn = true } = {}) {
  const { agent, user } = await signUp(app);
  const body = { statementDay: day, statementEmail: emailOn };
  if (answered) body.onboarded = true;
  await agent.patch("/api/settings").send(body);
  await pool.query("UPDATE users SET created_at = $2 WHERE id = $1", [user.id, "2026-10-01T00:00:00Z"]);
  return { agent, user };
}

// Statement emails only (the sign-up code mail goes to the same address).
const mailsTo = (email) => outbox.filter((m) => m.to === email && /statement$/.test(m.subject));

describe("who gets a statement, and when", () => {
  test("sends the statement of the period that just ended, on the statement day", async () => {
    const { user } = await person({ day: 13 });
    fake();
    const result = await sendDueStatements("2027-01-13");
    expect(result).toMatchObject({ sent: 1, failed: 0 });

    const [mail] = mailsTo(user.email);
    expect(mail.subject).toBe("Your 13 Dec – 12 Jan 2027 statement");
    expect(mail.text).toContain("Money received: ₹30,000.00");
    expect(mail.text).toContain("Money spent: ₹1,000.00");
    expect(mail.text).toContain("- food: ₹800.00 (80%)");
    expect(mail.text).toContain("/statement?month=2026-12");

    expect(flaskCalls[0]).toMatchObject({ month: "2026-12", start: "2026-12-13", end: "2027-01-12" });
  });

  test("only once per period, however often the job runs", async () => {
    const { user } = await person();
    fake();
    await sendDueStatements("2027-01-13");
    const again = await sendDueStatements("2027-01-13");
    const nextDay = await sendDueStatements("2027-01-14");
    expect(again.sent + nextDay.sent).toBe(0);
    expect(mailsTo(user.email)).toHaveLength(1);
  });

  test("a missed day is made up for during the first week, not after it", async () => {
    const { user } = await person();
    fake();
    expect((await sendDueStatements("2027-01-20")).sent).toBe(0); // 7 days in: too late
    expect(mailsTo(user.email)).toHaveLength(0);
    expect((await sendDueStatements("2027-01-19")).sent).toBe(1); // 6 days in: still fine
    expect(mailsTo(user.email)).toHaveLength(1);
  });

  test("nothing in the middle of a period", async () => {
    const { user } = await person();
    fake();
    expect((await sendDueStatements("2026-12-25")).sent).toBe(0);
    expect((await sendDueStatements("2027-01-12")).sent).toBe(0); // the last day, not the first
    expect(mailsTo(user.email)).toHaveLength(0);
  });

  test("everyone follows their own statement day", async () => {
    const a = await person({ day: 13 });
    const b = await person({ day: 1 });
    fake();
    await sendDueStatements("2027-01-13");
    expect(mailsTo(a.user.email)).toHaveLength(1);
    expect(mailsTo(b.user.email)).toHaveLength(0); // day 1 was due on 1 January (and 7 days have passed)
  });

  test("nothing for someone who turned the emails off", async () => {
    const { user } = await person({ emailOn: false });
    fake();
    await sendDueStatements("2027-01-13");
    expect(mailsTo(user.email)).toHaveLength(0);
  });

  test("nothing before the first-login questions are answered", async () => {
    const { user } = await person({ answered: false });
    fake();
    await sendDueStatements("2027-01-13");
    expect(mailsTo(user.email)).toHaveLength(0);
  });

  test("nothing for a period that ended before the account existed (joined after it ended)", async () => {
    const { user } = await person();
    await pool.query("UPDATE users SET created_at = $2 WHERE id = $1", [user.id, "2027-01-13T05:00:00Z"]);
    fake();
    await sendDueStatements("2027-01-13");
    expect(mailsTo(user.email)).toHaveLength(0);
  });

  test("a period with no data sends nothing and is not asked about again", async () => {
    const { user } = await person();
    fake({ flask: { ...FLASK, hasData: false } });
    const first = await sendDueStatements("2027-01-13");
    expect(first).toMatchObject({ sent: 0, noData: 1 });
    const callsBefore = flaskCalls.length;
    await sendDueStatements("2027-01-14");
    expect(flaskCalls.length).toBe(callsBefore);
    expect(mailsTo(user.email)).toHaveLength(0);
  });
});

describe("when something goes wrong", () => {
  test("a failed send is tried again on the next run", async () => {
    const { user } = await person();
    process.env.BREVO_API_KEY = "test-key";
    process.env.MAIL_FROM_EMAIL = "hello@example.com";
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});

    fake({ brevoOk: false });
    expect(await sendDueStatements("2027-01-13")).toMatchObject({ sent: 0, failed: 1 });

    fake({ brevoOk: true });
    expect(await sendDueStatements("2027-01-14")).toMatchObject({ sent: 1, failed: 0 });
    spy.mockRestore();
    expect(user.email).toBeDefined();
  });

  test("when the calculation service is down it gives up early and tries again later", async () => {
    const people = [];
    for (let i = 0; i < 5; i++) people.push(await person());
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});

    fake({ flaskDown: true });
    const down = await sendDueStatements("2027-01-13");
    expect(down.failed).toBe(3);
    expect(down.stopped).toBe(true);
    expect(flaskCalls).toHaveLength(3);

    fake();
    const later = await sendDueStatements("2027-01-14");
    spy.mockRestore();
    expect(later.sent).toBe(5);
  });
});

describe("the email itself", () => {
  test("user-written text cannot inject HTML", async () => {
    const { user } = await person();
    fake();
    await sendDueStatements("2027-01-13");
    const [mail] = mailsTo(user.email);
    expect(mail.html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(mail.html).not.toContain("<b>x</b>");
  });

  test("a calendar-month statement is named by its month", () => {
    const mail = buildEmail({
      name: "Eve Adams",
      statement: { ...FLASK, startDate: "2026-12-01", endDate: "2026-12-31", previousSpentPaise: 0, spentChangePaise: 100000 },
      appUrl: "https://app.example.com",
      month: "2026-12",
      unsubscribeUrl: "https://app.example.com/api/unsubscribe?u=1&t=x",
    });
    expect(mail.subject).toBe("Your December 2026 statement");
    expect(mail.text).toContain("Hi Eve,");
    expect(mail.text).not.toMatch(/than the period before/); // nothing to compare with
  });

  test("India's date is used, not the server's", () => {
    expect(todayInIndia(new Date("2027-01-12T20:00:00Z"))).toBe("2027-01-13");
    expect(todayInIndia(new Date("2027-01-12T18:00:00Z"))).toBe("2027-01-12");
  });
});

describe("turning the emails off", () => {
  test("the link in the email switches them off for that person only", async () => {
    const a = await person();
    const b = await person();
    fake();
    await sendDueStatements("2027-01-13");

    const link = /(http\S+\/api\/unsubscribe\?\S+)/.exec(mailsTo(a.user.email)[0].text)[1];
    const url = new URL(link);
    const res = await request(app).get(url.pathname + url.search);
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/emails are off/i);

    expect((await a.agent.get("/api/auth/me")).body.user.statementEmail).toBe(false);
    expect((await b.agent.get("/api/auth/me")).body.user.statementEmail).toBe(true);
  });

  test("a wrong or borrowed token does nothing", async () => {
    const a = await person();
    const b = await person();
    fake();
    await sendDueStatements("2027-01-13");
    const tokenOfB = /unsubscribe\?u=\d+&t=(\w+)/.exec(mailsTo(b.user.email)[0].text)[1];

    for (const query of [`u=${a.user.id}&t=${tokenOfB}`, `u=${a.user.id}&t=abc`, `u=${a.user.id}`, `u=abc&t=${tokenOfB}`]) {
      expect((await request(app).get(`/api/unsubscribe?${query}`)).status).toBe(400);
    }
    expect((await a.agent.get("/api/auth/me")).body.user.statementEmail).toBe(true);
  });

  test("the switch can be turned on and off in settings", async () => {
    const { agent } = await signUp(app);
    expect((await agent.patch("/api/settings").send({ statementEmail: false })).body.user.statementEmail).toBe(false);
    expect((await agent.patch("/api/settings").send({ statementEmail: true })).body.user.statementEmail).toBe(true);
    expect((await agent.patch("/api/settings").send({ statementEmail: "no" })).status).toBe(400);
  });
});

describe("the daily job endpoint", () => {
  const post = (key) => {
    const req = request(app).post("/api/jobs/send-statements");
    return key === undefined ? req : req.set("X-Job-Key", key);
  };

  test("is switched off when no secret is set", async () => {
    delete process.env.CRON_SECRET;
    expect((await post("anything")).status).toBe(503);
  });

  test("refuses a missing or wrong key", async () => {
    process.env.CRON_SECRET = "a-long-secret-for-the-job-123456";
    expect((await post()).status).toBe(401);
    expect((await post("wrong")).status).toBe(401);
    expect((await post("a-long-secret-for-the-job-12345")).status).toBe(401);
  });

  test("runs with the right key", async () => {
    process.env.CRON_SECRET = "a-long-secret-for-the-job-123456";
    fake();
    const res = await post("a-long-secret-for-the-job-123456");
    expect(res.status).toBe(200);
    expect(res.body).toEqual(expect.objectContaining({ today: expect.any(String), sent: expect.any(Number) }));
  });
});