jest.mock("../src/db", () => require("./helpers/db"));

const app = require("../src/app");
const { signUp } = require("./helpers/users");

let agent;
beforeAll(async () => {
  ({ agent } = await signUp(app));
  await agent.post("/api/incomes").send({ amount: "25000", kind: "monthly", source: "Salary", receivedOn: "2026-12-01" });
  await agent.post("/api/incomes").send({ amount: "800", kind: "daily", receivedOn: "2026-12-05" });
  await agent.post("/api/expenses").send({ amount: "40", category: "Tea", note: "morning", spentOn: "2026-12-09" });
  await agent.post("/api/expenses").send({ amount: "90", category: "food", spentOn: "2026-12-09" });
  await agent.post("/api/savings").send({ amount: "1000", kind: "deposit", note: "first", entryOn: "2026-12-03" });
  await agent.post("/api/savings").send({ amount: "200", kind: "withdraw", entryOn: "2026-12-06" });
  await agent.post("/api/expenses").send({ amount: "55", category: "food", spentOn: "2026-11-30" });
});

test("lists everything in the month, newest day first, with a type for each", async () => {
  const res = await agent.get("/api/history?month=2026-12");
  expect(res.status).toBe(200);
  const items = res.body.items;

  expect(items.map((i) => i.date)).toEqual([...items.map((i) => i.date)].sort().reverse());
  expect(items.map((i) => i.type).sort()).toEqual(
    ["expense", "expense", "income", "income", "savings_in", "savings_out"]
  );
  expect(items.find((i) => i.title === "Salary")).toMatchObject({ type: "income", amountPaise: 2500000 });
  expect(items.find((i) => i.title === "Daily wage")).toMatchObject({ type: "income", amountPaise: 80000 });
  expect(items.find((i) => i.type === "savings_in")).toMatchObject({ amountPaise: 100000, note: "first" });
  expect(items.find((i) => i.type === "savings_out")).toMatchObject({ amountPaise: 20000 });
});

test("within one day, the one added last comes first", async () => {
  const items = (await agent.get("/api/history?month=2026-12")).body.items;
  const day = items.filter((i) => i.date === "2026-12-09");
  expect(day.map((i) => i.title)).toEqual(["food", "tea"]);
});

test("only shows the month asked for", async () => {
  const november = (await agent.get("/api/history?month=2026-11")).body.items;
  expect(november).toHaveLength(1);
  expect(november[0]).toMatchObject({ title: "food", amountPaise: 5500, date: "2026-11-30" });
  expect((await agent.get("/api/history?month=2025-01")).body.items).toEqual([]);
});

test("needs a valid month", async () => {
  expect((await agent.get("/api/history")).status).toBe(400);
  expect((await agent.get("/api/history?month=December")).status).toBe(400);
});

test("never shows another person's records", async () => {
  const { agent: other } = await signUp(app, "Other");
  expect((await other.get("/api/history?month=2026-12")).body.items).toEqual([]);
});

test("needs a login", async () => {
  const request = require("supertest");
  expect((await request(app).get("/api/history?month=2026-12")).status).toBe(401);
});


test("an income shows how much of it cleared overspending", async () => {
  const { agent: a } = await signUp(app, "Over");
  await a.post("/api/expenses").send({ amount: "1000", category: "food", spentOn: "2026-10-05" });
  await a.post("/api/incomes").send({ amount: "400", kind: "daily", receivedOn: "2026-10-06" });
  await a.post("/api/incomes").send({ amount: "2000", kind: "monthly", receivedOn: "2026-10-07" });

  const items = (await a.get("/api/history?month=2026-10")).body.items;
  const small = items.find((i) => i.type === "income" && i.amountPaise === 40000);
  const big = items.find((i) => i.type === "income" && i.amountPaise === 200000);
  expect(small.coveredPaise).toBe(40000); // all of it went to the overspend
  expect(big.coveredPaise).toBe(60000); // only the remaining 600 was owed
});

test("an income with nothing overspent covers nothing, and bills alone are not overspending", async () => {
  const { agent: a } = await signUp(app, "Fine");
  await a.post("/api/bills").send({ name: "Rent", amount: "4000", dueDay: 5 });
  await a.post("/api/incomes").send({ amount: "9000", kind: "monthly", receivedOn: "2026-10-01" });
  const items = (await a.get("/api/history?month=2026-10")).body.items;
  expect(items[0].coveredPaise).toBe(0);
});