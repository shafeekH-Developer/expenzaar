// Paying a due takes the money out like any spending, and unpaying gives it back.
jest.mock("../src/db", () => require("./helpers/db"));

const app = require("../src/app");
const { signUp } = require("./helpers/users");

let agent;
beforeAll(async () => {
  ({ agent } = await signUp(app));
});

async function newDue(title, amount = "500", dueOn = "2026-12-12") {
  const res = await agent.post("/api/dues").send({ title, amount, dueOn });
  return res.body.due.id;
}

async function monthItems(month = "2026-12") {
  return (await agent.get(`/api/history?month=${month}`)).body.items;
}

test("paying records one payment on the date sent, and shows in history as a due", async () => {
  const id = await newDue("College fee", "5000");
  const res = await agent.post(`/api/dues/${id}/pay`).send({ paidOn: "2026-12-09" });
  expect(res.status).toBe(200);
  expect(res.body.due.paid).toBe(true);

  const fee = (await monthItems()).filter((i) => i.title === "College fee");
  expect(fee).toEqual([
    expect.objectContaining({ type: "due", amountPaise: 500000, date: "2026-12-09" }),
  ]);
});

test("paying twice does not charge twice", async () => {
  const id = await newDue("Phone EMI", "999");
  await agent.post(`/api/dues/${id}/pay`).send({ paidOn: "2026-12-09" });
  const again = await agent.post(`/api/dues/${id}/pay`).send({ paidOn: "2026-12-09" });
  expect(again.status).toBe(200);
  const payments = (await monthItems()).filter((i) => i.title === "Phone EMI");
  expect(payments).toHaveLength(1);
});

test("marking unpaid takes the payment away again", async () => {
  const id = await newDue("Insurance", "1200");
  await agent.post(`/api/dues/${id}/pay`).send({ paidOn: "2026-12-09" });
  const res = await agent.post(`/api/dues/${id}/unpay`);
  expect(res.body.due.paid).toBe(false);
  expect((await monthItems()).filter((i) => i.title === "Insurance")).toHaveLength(0);

  // and it can be paid again
  await agent.post(`/api/dues/${id}/pay`).send({ paidOn: "2026-12-10" });
  expect((await monthItems()).filter((i) => i.title === "Insurance")).toHaveLength(1);
});

test("editing a paid due changes the payment too", async () => {
  const id = await newDue("Rent share", "2000");
  await agent.post(`/api/dues/${id}/pay`).send({ paidOn: "2026-12-09" });
  await agent.put(`/api/dues/${id}`).send({ title: "Rent share", amount: "2500", dueOn: "2026-12-12", note: "" });
  const payment = (await monthItems()).find((i) => i.title === "Rent share");
  expect(payment.amountPaise).toBe(250000);
});

test("deleting a paid due keeps the money record in history", async () => {
  const id = await newDue("Old loan", "700");
  await agent.post(`/api/dues/${id}/pay`).send({ paidOn: "2026-12-09" });
  await agent.delete(`/api/dues/${id}`);
  const kept = (await monthItems()).filter((i) => i.amountPaise === 70000);
  expect(kept).toHaveLength(1);
});

test("a bad paid-on date is refused and nothing is charged", async () => {
  const id = await newDue("Gym", "300");
  const res = await agent.post(`/api/dues/${id}/pay`).send({ paidOn: "09/12/2026" });
  expect(res.status).toBe(400);
  const dues = (await agent.get("/api/dues")).body.dues;
  expect(dues.find((d) => d.id === id).paid).toBe(false);
});

test("without a date, today's date is used", async () => {
  const id = await newDue("Water bill", "150");
  const res = await agent.post(`/api/dues/${id}/pay`);
  expect(res.status).toBe(200);
  const today = new Date().toISOString().slice(0, 7);
  expect((await monthItems(today)).some((i) => i.title === "Water bill")).toBe(true);
});

test("payments made through dues are not in the expense list and cannot be changed there", async () => {
  const id = await newDue("Internet", "800");
  await agent.post(`/api/dues/${id}/pay`).send({ paidOn: "2026-12-09" });

  const listed = await agent.get("/api/expenses?month=2026-12");
  expect(listed.body.expenses.some((e) => e.note === "Internet")).toBe(false);

  const all = await agent.get("/api/history?month=2026-12");
  const key = all.body.items.find((i) => i.title === "Internet").key; // "expense-<id>"
  const expenseId = key.split("-")[1];
  expect((await agent.delete(`/api/expenses/${expenseId}`)).status).toBe(404);
  const edit = await agent.put(`/api/expenses/${expenseId}`).send({ amount: "1", category: "x", spentOn: "2026-12-09" });
  expect(edit.status).toBe(404);
  expect((await monthItems()).some((i) => i.title === "Internet")).toBe(true);
});

test("someone else cannot pay or unpay my due", async () => {
  const id = await newDue("Mine only", "400");
  const { agent: other } = await signUp(app, "Other");
  expect((await other.post(`/api/dues/${id}/pay`).send({ paidOn: "2026-12-09" })).status).toBe(404);
  expect((await other.post(`/api/dues/${id}/unpay`)).status).toBe(404);
  expect((await agent.get("/api/dues")).body.dues.find((d) => d.id === id).paid).toBe(false);
});