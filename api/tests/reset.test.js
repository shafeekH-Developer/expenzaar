jest.mock("../src/db", () => require("./helpers/db"));

const app = require("../src/app");
const request = require("supertest");
const { signUp } = require("./helpers/users");

const PASSWORD = "Passw0rd!long";

// A person with a bit of everything, and the first-login questions already answered.
async function filledUp() {
  const { agent, user } = await signUp(app);
  await agent.patch("/api/settings").send({
    payType: "daily",
    salaryRange: "15-30",
    statementDay: 13,
    monthlySavingTarget: "2000",
    coverOverspendFromSavings: false,
    statementEmail: false,
    onboarded: true,
  });
  await agent.post("/api/incomes").send({ amount: "25000", kind: "monthly", receivedOn: "2026-12-01" });
  await agent.post("/api/bills").send({ name: "Rent", amount: "4000", dueDay: 5 });
  await agent.post("/api/expenses").send({ amount: "40", category: "tea", spentOn: "2026-12-09" });
  await agent.post("/api/savings").send({ amount: "1000", kind: "deposit", entryOn: "2026-12-03" });
  const due = (await agent.post("/api/dues").send({ title: "Fee", amount: "900", dueOn: "2026-12-20" })).body.due;
  await agent.post(`/api/dues/${due.id}/pay`).send({});
  await agent.post("/api/goals").send({ name: "Watch", price: "3000" });
  return { agent, user };
}

test("a wrong password changes nothing", async () => {
  const { agent } = await filledUp();
  const res = await agent.post("/api/settings/reset").send({ password: "not-the-password-1" });
  expect(res.status).toBe(400);
  expect(res.body.fields.password).toEqual(expect.any(String));
  expect((await agent.get("/api/incomes")).body.incomes).toHaveLength(1);
  expect((await agent.get("/api/auth/me")).body.user.onboarded).toBe(true);
});

test("no password at all is refused", async () => {
  const { agent } = await filledUp();
  expect((await agent.post("/api/settings/reset").send({})).status).toBe(400);
  expect((await agent.post("/api/settings/reset").send({ password: 123 })).status).toBe(400);
});

test("you must be logged in", async () => {
  const res = await request(app).post("/api/settings/reset").send({ password: PASSWORD });
  expect(res.status).toBe(401);
});

test("starting over clears everything and puts the settings back to a new account", async () => {
  const { agent, user } = await filledUp();
  const res = await agent.post("/api/settings/reset").send({ password: PASSWORD });
  expect(res.status).toBe(200);
  expect(res.body.user).toMatchObject({
    id: user.id,
    email: user.email,
    name: user.name,
    onboarded: false,
    payType: null,
    salaryRange: null,
    statementDay: 1,
    monthlySavingTargetPaise: 0,
    coverOverspendFromSavings: true,
    statementEmail: true,
  });

  expect((await agent.get("/api/incomes")).body.incomes).toEqual([]);
  expect((await agent.get("/api/bills")).body.bills).toEqual([]);
  expect((await agent.get("/api/expenses")).body.expenses).toEqual([]);
  expect((await agent.get("/api/savings")).body.entries).toEqual([]);
  expect((await agent.get("/api/dues")).body.dues).toEqual([]);
  expect((await agent.get("/api/goals")).body.goals).toEqual([]);
  expect((await agent.get("/api/history?month=2026-12")).body.items).toEqual([]);
});

test("the same account still works afterwards: same login, and it can start again", async () => {
  const { agent, user } = await filledUp();
  await agent.post("/api/settings/reset").send({ password: PASSWORD });

  const again = request.agent(app);
  const login = await again.post("/api/auth/login").send({ email: user.email, password: PASSWORD });
  expect(login.status).toBe(200);
  expect(login.body.user.onboarded).toBe(false);

  await again.patch("/api/settings").send({ payType: "monthly", onboarded: true });
  expect((await again.post("/api/expenses").send({ amount: "10", category: "tea", spentOn: "2026-12-10" })).status).toBe(201);
});

test("only your own data is cleared", async () => {
  const alice = await filledUp();
  const bob = await filledUp();
  await alice.agent.post("/api/settings/reset").send({ password: PASSWORD });
  expect((await bob.agent.get("/api/incomes")).body.incomes).toHaveLength(1);
  expect((await bob.agent.get("/api/goals")).body.goals).toHaveLength(1);
  expect((await bob.agent.get("/api/auth/me")).body.user.onboarded).toBe(true);
});