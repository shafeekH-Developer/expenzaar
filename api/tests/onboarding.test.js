jest.mock("../src/db", () => require("./helpers/db"));

const app = require("../src/app");
const { cycleRange, shiftMonth } = require("../src/cycle");
const { signUp } = require("./helpers/users");

const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
});

function fakeAnalytics() {
  const calls = [];
  global.fetch = jest.fn(async (url, options) => {
    calls.push({ body: JSON.parse(options.body) });
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  });
  return calls;
}

describe("first-login questions", () => {
  test("a new user has not answered yet, and starts with statement day 1", async () => {
    const { user } = await signUp(app);
    expect(user).toMatchObject({ onboarded: false, payType: null, salaryRange: null, statementDay: 1 });
  });

  test("saves pay type, salary range and statement day, and marks the questions as answered", async () => {
    const { agent } = await signUp(app);
    const res = await agent
      .patch("/api/settings")
      .send({ payType: "monthly", salaryRange: "15-30", statementDay: 13, onboarded: true });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ onboarded: true, payType: "monthly", salaryRange: "15-30", statementDay: 13 });

    const me = await agent.get("/api/auth/me");
    expect(me.body.user).toMatchObject({ onboarded: true, payType: "monthly", statementDay: 13 });
  });

  test("skipping keeps the defaults but still counts as answered", async () => {
    const { agent } = await signUp(app);
    const res = await agent.patch("/api/settings").send({ onboarded: true });
    expect(res.body.user).toMatchObject({ onboarded: true, payType: null, salaryRange: null, statementDay: 1 });
  });

  test("the range can be cleared with null, and other settings do not touch it", async () => {
    const { agent } = await signUp(app);
    await agent.patch("/api/settings").send({ salaryRange: "30-50" });
    const other = await agent.patch("/api/settings").send({ statementDay: 5 });
    expect(other.body.user.salaryRange).toBe("30-50");
    const cleared = await agent.patch("/api/settings").send({ salaryRange: null });
    expect(cleared.body.user.salaryRange).toBeNull();
  });

  test.each([
    [{ payType: "weekly" }, "payType"],
    [{ payType: 5 }, "payType"],
    [{ salaryRange: "rich" }, "salaryRange"],
    [{ salaryRange: 15 }, "salaryRange"],
    [{ salaryRange: "__proto__" }, "salaryRange"],
    [{ statementDay: 0 }, "statementDay"],
    [{ statementDay: 29 }, "statementDay"],
    [{ statementDay: 13.5 }, "statementDay"],
    [{ statementDay: "13" }, "statementDay"],
    [{ onboarded: false }, "onboarded"],
  ])("refuses %j", async (body, field) => {
    const { agent } = await signUp(app);
    const res = await agent.patch("/api/settings").send(body);
    expect(res.status).toBe(400);
    expect(res.body.fields[field]).toBeDefined();
  });

  test("answers are per user", async () => {
    const { agent } = await signUp(app);
    const { agent: other } = await signUp(app);
    await agent.patch("/api/settings").send({ statementDay: 20, onboarded: true });
    expect((await other.get("/api/auth/me")).body.user).toMatchObject({ statementDay: 1, onboarded: false });
  });
});

describe("cycle dates", () => {
  test("day 13 runs from the 13th to the 12th of the next month", () => {
    expect(cycleRange("2026-12", 13)).toEqual({ start: "2026-12-13", end: "2027-01-13", last: "2027-01-12" });
  });
  test("day 1 is the calendar month, including February", () => {
    expect(cycleRange("2027-02", 1)).toEqual({ start: "2027-02-01", end: "2027-03-01", last: "2027-02-28" });
    expect(cycleRange("2028-02", 1).last).toBe("2028-02-29");
  });
  test("day 28 works in every month", () => {
    expect(cycleRange("2027-01", 28)).toEqual({ start: "2027-01-28", end: "2027-02-28", last: "2027-02-27" });
  });
  test("moving months crosses the year", () => {
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  });
});

describe("statement by pay cycle", () => {
  test("uses the user's statement day for the period and for the one before", async () => {
    const { agent } = await signUp(app);
    await agent.patch("/api/settings").send({ statementDay: 13 });

    await agent.post("/api/incomes").send({ amount: "30000", kind: "monthly", receivedOn: "2026-12-13" });
    await agent.post("/api/incomes").send({ amount: "999", kind: "daily", receivedOn: "2026-12-12" }); // before the cycle
    await agent.post("/api/expenses").send({ amount: "200", category: "food", spentOn: "2026-12-13" });
    await agent.post("/api/expenses").send({ amount: "300", category: "tea", spentOn: "2027-01-12" });
    await agent.post("/api/expenses").send({ amount: "400", category: "food", spentOn: "2027-01-13" }); // next cycle
    await agent.post("/api/expenses").send({ amount: "50", category: "tea", spentOn: "2026-11-13" }); // previous cycle
    await agent.post("/api/expenses").send({ amount: "70", category: "tea", spentOn: "2026-12-12" }); // previous cycle

    const calls = fakeAnalytics();
    const res = await agent.get("/api/statement?month=2026-12");
    expect(res.status).toBe(200);

    const sent = calls[0].body;
    expect(sent.start).toBe("2026-12-13");
    expect(sent.end).toBe("2027-01-12");
    expect(sent.incomes).toEqual([{ amountPaise: 3000000, receivedOn: "2026-12-13" }]);
    expect(sent.expenses.map((e) => e.spentOn).sort()).toEqual(["2026-12-13", "2027-01-12"]);
    expect(sent.previousSpentPaise).toBe(12000); // 50 + 70
  });

  test("with the default day 1 it is the calendar month", async () => {
    const { agent } = await signUp(app);
    const calls = fakeAnalytics();
    await agent.get("/api/statement?month=2026-11");
    expect(calls[0].body.start).toBe("2026-11-01");
    expect(calls[0].body.end).toBe("2026-11-30");
  });
});