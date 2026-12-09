// The most important tests: one person must never see or change another person's money.
jest.mock("../src/db", () => require("./helpers/db"));

const app = require("../src/app");
const { signUp } = require("./helpers/users");

let alice;
let bob;
const ids = {};

beforeAll(async () => {
  ({ agent: alice } = await signUp(app, "Alice"));
  ({ agent: bob } = await signUp(app, "Bob"));

  ids.income = (await alice.post("/api/incomes").send({ amount: "5000", kind: "monthly", receivedOn: "2026-12-01" })).body.income.id;
  ids.bill = (await alice.post("/api/bills").send({ name: "Rent", amount: "3000", dueDay: 1 })).body.bill.id;
  ids.expense = (await alice.post("/api/expenses").send({ amount: "40", category: "tea", spentOn: "2026-12-09" })).body.expense.id;
  ids.due = (await alice.post("/api/dues").send({ title: "Fee", amount: "900", dueOn: "2026-12-20" })).body.due.id;
  ids.saving = (await alice.post("/api/savings").send({ amount: "700", kind: "deposit", entryOn: "2026-12-09" })).body.entry.id;
});

test("Bob sees none of Alice's data in any list", async () => {
  for (const [path, key] of [
    ["incomes", "incomes"],
    ["bills", "bills"],
    ["expenses", "expenses"],
    ["dues", "dues"],
    ["savings", "entries"],
  ]) {
    const res = await bob.get(`/api/${path}`);
    expect([path, res.body[key]]).toEqual([path, []]);
  }
  expect((await bob.get("/api/savings")).body.balancePaise).toBe(0);
});

test("Bob cannot delete Alice's records (404, and they are still there)", async () => {
  expect((await bob.delete(`/api/incomes/${ids.income}`)).status).toBe(404);
  expect((await bob.delete(`/api/bills/${ids.bill}`)).status).toBe(404);
  expect((await bob.delete(`/api/expenses/${ids.expense}`)).status).toBe(404);
  expect((await bob.delete(`/api/dues/${ids.due}`)).status).toBe(404);
  expect((await bob.delete(`/api/savings/${ids.saving}`)).status).toBe(404);

  expect((await alice.get("/api/incomes")).body.incomes).toHaveLength(1);
  expect((await alice.get("/api/bills")).body.bills).toHaveLength(1);
  expect((await alice.get("/api/expenses")).body.expenses).toHaveLength(1);
  expect((await alice.get("/api/dues")).body.dues).toHaveLength(1);
  expect((await alice.get("/api/savings")).body.entries).toHaveLength(1);
});

test("Bob cannot edit, pay or pause Alice's records", async () => {
  const bill = await bob.put(`/api/bills/${ids.bill}`).send({ name: "Hacked", amount: "1", dueDay: 1, active: false });
  expect(bill.status).toBe(404);
  const expense = await bob.put(`/api/expenses/${ids.expense}`).send({ amount: "1", category: "x", spentOn: "2026-12-09" });
  expect(expense.status).toBe(404);
  expect((await bob.post(`/api/dues/${ids.due}/pay`)).status).toBe(404);
  const due = await bob.put(`/api/dues/${ids.due}`).send({ title: "Hacked", amount: "1", dueOn: "2026-12-20" });
  expect(due.status).toBe(404);

  const rent = (await alice.get("/api/bills")).body.bills[0];
  expect(rent).toMatchObject({ name: "Rent", active: true, amountPaise: 300000 });
  expect((await alice.get("/api/dues")).body.dues[0].paid).toBe(false);
});

test("Bob's savings withdrawal is checked against Bob's balance, not Alice's", async () => {
  const res = await bob.post("/api/savings").send({ amount: "100", kind: "withdraw", entryOn: "2026-12-09" });
  expect(res.status).toBe(400);
});

test("Bob's settings change does not touch Alice's", async () => {
  await bob.patch("/api/settings").send({ monthlySavingTarget: "9999" });
  const me = await alice.get("/api/auth/me");
  expect(me.body.user.monthlySavingTargetPaise).toBe(0);
});