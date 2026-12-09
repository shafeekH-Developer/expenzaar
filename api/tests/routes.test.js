jest.mock("../src/db", () => require("./helpers/db"));

const app = require("../src/app");
const { signUp } = require("./helpers/users");

let agent;
beforeAll(async () => {
  ({ agent } = await signUp(app));
});

describe("incomes", () => {
  test("add, list by month, delete", async () => {
    const dec = await agent
      .post("/api/incomes")
      .send({ amount: "25000", kind: "monthly", source: "Salary", receivedOn: "2026-12-01" });
    expect(dec.status).toBe(201);
    expect(dec.body.income).toMatchObject({ amountPaise: 2500000, kind: "monthly", receivedOn: "2026-12-01" });

    await agent.post("/api/incomes").send({ amount: "800.50", kind: "daily", receivedOn: "2026-11-30" });

    const december = await agent.get("/api/incomes?month=2026-12");
    expect(december.body.incomes).toHaveLength(1);
    const all = await agent.get("/api/incomes");
    expect(all.body.incomes).toHaveLength(2);

    expect((await agent.delete(`/api/incomes/${dec.body.income.id}`)).status).toBe(200);
    expect((await agent.get("/api/incomes?month=2026-12")).body.incomes).toHaveLength(0);
  });

  test("rejects bad input with a message per field", async () => {
    const res = await agent.post("/api/incomes").send({ amount: "abc", kind: "weekly", receivedOn: "2026-02-30" });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fields).sort()).toEqual(["amount", "kind", "receivedOn"]);
  });

  test("rejects a bad month filter", async () => {
    expect((await agent.get("/api/incomes?month=December")).status).toBe(400);
  });
});

describe("bills", () => {
  test("add, pause with PUT, resume, delete", async () => {
    const created = await agent.post("/api/bills").send({ name: "Rent", amount: "5000", dueDay: 5 });
    expect(created.status).toBe(201);
    expect(created.body.bill).toMatchObject({ name: "Rent", amountPaise: 500000, dueDay: 5, active: true });
    const id = created.body.bill.id;

    const body = { name: "Rent", category: "bill", amount: "5000.00", dueDay: 5 };
    const paused = await agent.put(`/api/bills/${id}`).send({ ...body, active: false });
    expect(paused.body.bill.active).toBe(false);
    const resumed = await agent.put(`/api/bills/${id}`).send({ ...body, active: true });
    expect(resumed.body.bill.active).toBe(true);

    expect((await agent.delete(`/api/bills/${id}`)).status).toBe(200);
    expect((await agent.delete(`/api/bills/${id}`)).status).toBe(404);
  });

  test.each([0, 32, 1.5, "x"])("refuses due day %p", async (dueDay) => {
    const res = await agent.post("/api/bills").send({ name: "Bad", amount: "10", dueDay });
    expect(res.status).toBe(400);
    expect(res.body.fields.dueDay).toBeDefined();
  });
});

describe("expenses", () => {
  test("add, list a day, list a month, update, delete", async () => {
    const made = await agent
      .post("/api/expenses")
      .send({ amount: "40", category: "Tea", note: "morning", spentOn: "2026-12-09" });
    expect(made.status).toBe(201);
    expect(made.body.expense).toMatchObject({ amountPaise: 4000, category: "tea", spentOn: "2026-12-09" });
    const id = made.body.expense.id;

    await agent.post("/api/expenses").send({ amount: "10", category: "food", spentOn: "2026-12-08" });

    const day = await agent.get("/api/expenses?from=2026-12-09&to=2026-12-09");
    expect(day.body.expenses).toHaveLength(1);
    const month = await agent.get("/api/expenses?month=2026-12");
    expect(month.body.expenses.length).toBeGreaterThanOrEqual(2);

    const updated = await agent
      .put(`/api/expenses/${id}`)
      .send({ amount: "45", category: "tea", note: "", spentOn: "2026-12-09" });
    expect(updated.body.expense.amountPaise).toBe(4500);

    expect((await agent.delete(`/api/expenses/${id}`)).status).toBe(200);
  });

  test("needs both from and to", async () => {
    expect((await agent.get("/api/expenses?from=2026-12-01")).status).toBe(400);
  });

  test.each([
    [{ amount: "0", category: "x", spentOn: "2026-12-09" }, "amount"],
    [{ amount: "10", category: "", spentOn: "2026-12-09" }, "category"],
    [{ amount: "10", category: "x".repeat(41), spentOn: "2026-12-09" }, "category"],
    [{ amount: "10", category: "x", spentOn: "09-12-2026" }, "spentOn"],
    [{ amount: "10", category: "x", note: "n".repeat(201), spentOn: "2026-12-09" }, "note"],
  ])("refuses %j", async (body, field) => {
    const res = await agent.post("/api/expenses").send(body);
    expect(res.status).toBe(400);
    expect(res.body.fields[field]).toBeDefined();
  });

  test("an id that is not a number is a 404, not a crash", async () => {
    expect((await agent.delete("/api/expenses/abc")).status).toBe(404);
    expect((await agent.delete("/api/expenses/99999999999")).status).toBe(404);
  });
});

describe("savings", () => {
  test("deposits and withdrawals change the balance, and overdrawing is refused", async () => {
    const dep = await agent.post("/api/savings").send({ amount: "1000", kind: "deposit", entryOn: "2026-12-09" });
    expect(dep.status).toBe(201);
    expect(dep.body.balancePaise).toBe(100000);

    const tooMuch = await agent.post("/api/savings").send({ amount: "5000", kind: "withdraw", entryOn: "2026-12-09" });
    expect(tooMuch.status).toBe(400);
    expect(tooMuch.body.fields.amount).toMatch(/cannot withdraw more/i);

    const out = await agent.post("/api/savings").send({ amount: "250.50", kind: "withdraw", entryOn: "2026-12-09" });
    expect(out.body.balancePaise).toBe(74950);

    const list = await agent.get("/api/savings");
    expect(list.body.balancePaise).toBe(74950);
    expect(list.body.entries).toHaveLength(2);

    const removed = await agent.delete(`/api/savings/${out.body.entry.id}`);
    expect(removed.body.balancePaise).toBe(100000);
  });
});

describe("dues", () => {
  test("add, pay, unpay, update, delete; unpaid come first", async () => {
    const a = await agent.post("/api/dues").send({ title: "Later", amount: "100", dueOn: "2026-12-30" });
    const b = await agent.post("/api/dues").send({ title: "Sooner", amount: "200", dueOn: "2026-12-10", note: "n" });
    expect(a.status).toBe(201);
    expect(b.body.due).toMatchObject({ title: "Sooner", paid: false, dueOn: "2026-12-10", amountPaise: 20000 });

    const listed = await agent.get("/api/dues");
    const titles = listed.body.dues.map((d) => d.title);
    expect(titles.indexOf("Sooner")).toBeLessThan(titles.indexOf("Later"));

    const paid = await agent.post(`/api/dues/${b.body.due.id}/pay`);
    expect(paid.body.due.paid).toBe(true);
    const afterPay = (await agent.get("/api/dues")).body.dues.map((d) => d.title);
    expect(afterPay[afterPay.length - 1]).toBe("Sooner");

    const unpaid = await agent.post(`/api/dues/${b.body.due.id}/unpay`);
    expect(unpaid.body.due.paid).toBe(false);

    const edited = await agent
      .put(`/api/dues/${a.body.due.id}`)
      .send({ title: "Later", amount: "150", dueOn: "2026-12-31", note: "" });
    expect(edited.body.due).toMatchObject({ amountPaise: 15000, dueOn: "2026-12-31" });

    expect((await agent.delete(`/api/dues/${a.body.due.id}`)).status).toBe(200);
  });

  test("refuses a missing title and an impossible date", async () => {
    const res = await agent.post("/api/dues").send({ title: " ", amount: "10", dueOn: "2026-02-31" });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fields).sort()).toEqual(["dueOn", "title"]);
  });
});

describe("settings", () => {
  test("updates the saving target and the cover setting, together or alone", async () => {
    const first = await agent.patch("/api/settings").send({ monthlySavingTarget: "2000" });
    expect(first.body.user.monthlySavingTargetPaise).toBe(200000);
    expect(first.body.user.coverOverspendFromSavings).toBe(true);

    const second = await agent.patch("/api/settings").send({ coverOverspendFromSavings: false });
    expect(second.body.user.coverOverspendFromSavings).toBe(false);
    expect(second.body.user.monthlySavingTargetPaise).toBe(200000);

    const zero = await agent.patch("/api/settings").send({ monthlySavingTarget: "0" });
    expect(zero.body.user.monthlySavingTargetPaise).toBe(0);
  });

  test("refuses bad values", async () => {
    expect((await agent.patch("/api/settings").send({ monthlySavingTarget: "-1" })).status).toBe(400);
    expect((await agent.patch("/api/settings").send({ coverOverspendFromSavings: "yes" })).status).toBe(400);
  });
});