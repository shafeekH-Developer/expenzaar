jest.mock("../src/db", () => require("./helpers/db"));

const app = require("../src/app");
const { signUp } = require("./helpers/users");

const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
});

function fakeAnalytics(reply = { ok: true }) {
  const calls = [];
  global.fetch = jest.fn(async (url, options) => {
    calls.push({ url: String(url), options, body: JSON.parse(options.body) });
    return { ok: true, status: 200, json: async () => reply };
  });
  return calls;
}

test("needs a valid month", async () => {
  const { agent } = await signUp(app);
  expect((await agent.get("/api/statement")).status).toBe(400);
  expect((await agent.get("/api/statement?month=November")).status).toBe(400);
  expect((await agent.get("/api/statement?month=2026-13")).status).toBe(400);
});

test("sends only this user's records for that month, plus last month's total spending", async () => {
  const { agent } = await signUp(app, "Eve");
  const { agent: other } = await signUp(app, "Frank");

  await agent.post("/api/incomes").send({ amount: "25000", kind: "monthly", receivedOn: "2026-11-01" });
  await agent.post("/api/incomes").send({ amount: "900", kind: "daily", receivedOn: "2026-12-02" }); // other month
  await agent.post("/api/expenses").send({ amount: "300", category: "Food", spentOn: "2026-11-03" });
  await agent.post("/api/expenses").send({ amount: "120", category: "tea", spentOn: "2026-10-30" }); // last month
  await agent.post("/api/expenses").send({ amount: "80", category: "tea", spentOn: "2026-10-02" }); // last month
  await agent.post("/api/savings").send({ amount: "3000", kind: "deposit", entryOn: "2026-11-02" });
  await other.post("/api/expenses").send({ amount: "777", category: "other", spentOn: "2026-11-04" });

  const calls = fakeAnalytics({ statement: true });
  const res = await agent.get("/api/statement?month=2026-11");

  expect(res.status).toBe(200);
  expect(res.body).toEqual({ statement: true });
  expect(calls).toHaveLength(1);
  expect(calls[0].url).toBe("http://analytics.test/v1/statement");
  expect(calls[0].options.headers["X-Analytics-Key"]).toBe("test-analytics-key-123456");

  const sent = calls[0].body;
  expect(sent.month).toBe("2026-11");
  expect(sent.previousSpentPaise).toBe(20000); // 120 + 80 in October
  expect(sent.incomes).toEqual([{ amountPaise: 2500000, receivedOn: "2026-11-01" }]);
  expect(sent.expenses).toEqual([{ amountPaise: 30000, category: "food", spentOn: "2026-11-03" }]);
  expect(sent.savings).toEqual([{ amountPaise: 300000, kind: "deposit", entryOn: "2026-11-02" }]);
  expect(JSON.stringify(sent)).not.toMatch(/777|password|email/i);
});

test("January looks back to December of the year before", async () => {
  const { agent } = await signUp(app);
  await agent.post("/api/expenses").send({ amount: "50", category: "tea", spentOn: "2026-12-31" });
  const calls = fakeAnalytics();
  await agent.get("/api/statement?month=2027-01");
  expect(calls[0].body.previousSpentPaise).toBe(5000);
});

test("a down analytics service gives a friendly 502", async () => {
  const { agent } = await signUp(app);
  global.fetch = jest.fn(async () => {
    throw new Error("connect ECONNREFUSED");
  });
  const spy = jest.spyOn(console, "error").mockImplementation(() => {});
  const res = await agent.get("/api/statement?month=2026-11");
  spy.mockRestore();
  expect(res.status).toBe(502);
  expect(res.body.error).toMatch(/not available/i);
});

test("needs a login", async () => {
  const request = require("supertest");
  expect((await request(app).get("/api/statement?month=2026-11")).status).toBe(401);
});