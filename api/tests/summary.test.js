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

test("needs today's date", async () => {
  const { agent } = await signUp(app);
  const res = await agent.get("/api/summary");
  expect(res.status).toBe(400);
  expect((await agent.get("/api/summary?today=09-12-2026")).status).toBe(400);
});

test("sends this user's figures, and only this user's, to the analytics service with the shared key", async () => {
  const { agent } = await signUp(app, "Carol");
  const { agent: other } = await signUp(app, "Dave");

  await agent.post("/api/incomes").send({ amount: "5000", kind: "monthly", receivedOn: "2026-12-01" });
  await agent.post("/api/bills").send({ name: "Rent", amount: "4000", dueDay: 5 });
  await agent.post("/api/expenses").send({ amount: "40", category: "tea", spentOn: "2026-12-09" });
  await agent.post("/api/dues").send({ title: "Fee", amount: "900", dueOn: "2026-12-12" });
  await other.post("/api/expenses").send({ amount: "777", category: "other", spentOn: "2026-12-09" });

  const calls = fakeAnalytics({ budget: { fake: true } });
  const res = await agent.get("/api/summary?today=2026-12-09");

  expect(res.status).toBe(200);
  expect(res.body).toEqual({ budget: { fake: true } });

  expect(calls).toHaveLength(1);
  expect(calls[0].url).toBe("http://analytics.test/v1/summary");
  expect(calls[0].options.headers["X-Analytics-Key"]).toBe("test-analytics-key-123456");

  const sent = calls[0].body;
  expect(sent.today).toBe("2026-12-09");
  expect(sent.incomes).toEqual([{ amountPaise: 500000, receivedOn: "2026-12-01" }]);
  expect(sent.bills).toEqual([{ amountPaise: 400000, active: true }]);
  expect(sent.expenses).toEqual([{ amountPaise: 4000, category: "tea", spentOn: "2026-12-09", isDue: false }]);
  expect(sent.dues).toEqual([expect.objectContaining({ title: "Fee", amountPaise: 90000, dueOn: "2026-12-12", paid: false })]);
  expect(JSON.stringify(sent)).not.toMatch(/777|password|email/i);
});

test("a paid due is not sent as unpaid", async () => {
  const { agent } = await signUp(app);
  const due = await agent.post("/api/dues").send({ title: "Fee", amount: "10", dueOn: "2026-12-12" });
  await agent.post(`/api/dues/${due.body.due.id}/pay`);

  const calls = fakeAnalytics();
  await agent.get("/api/summary?today=2026-12-09");
  expect(calls[0].body.dues).toEqual([]);
});

test("a down analytics service gives a friendly 502, not a crash", async () => {
  const { agent } = await signUp(app);
  global.fetch = jest.fn(async () => {
    throw new Error("connect ECONNREFUSED");
  });
  const spy = jest.spyOn(console, "error").mockImplementation(() => {});
  const res = await agent.get("/api/summary?today=2026-12-09");
  spy.mockRestore();
  expect(res.status).toBe(502);
  expect(res.body.error).toMatch(/not available/i);
});

test("a paid due is sent as an expense marked isDue", async () => {
  const { agent } = await signUp(app);
  const due = await agent.post("/api/dues").send({ title: "Fee", amount: "500", dueOn: "2026-12-12" });
  await agent.post(`/api/dues/${due.body.due.id}/pay`).send({ paidOn: "2026-12-09" });

  const calls = fakeAnalytics();
  await agent.get("/api/summary?today=2026-12-09");
  expect(calls[0].body.expenses).toEqual([
    { amountPaise: 50000, category: "dues", spentOn: "2026-12-09", isDue: true },
  ]);
  expect(calls[0].body.dues).toEqual([]);
});