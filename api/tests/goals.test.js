jest.mock("../src/db", () => require("./helpers/db"));

const app = require("../src/app");
const { signUp } = require("./helpers/users");

async function setup(savings = "0", target = "0") {
  const { agent } = await signUp(app);
  if (savings !== "0") {
    await agent.post("/api/savings").send({ amount: savings, kind: "deposit", entryOn: "2026-12-01" });
  }
  if (target !== "0") await agent.patch("/api/settings").send({ monthlySavingTarget: target });
  return agent;
}

async function add(agent, name, price) {
  return (await agent.post("/api/goals").send({ name, price })).body.id;
}

const rs = (n) => n * 100;

test("a goal needs a name and a price above zero", async () => {
  const agent = await setup();
  const res = await agent.post("/api/goals").send({ name: "", price: "0" });
  expect(res.status).toBe(400);
  expect(res.body.fields).toEqual({ name: expect.any(String), price: expect.any(String) });
  expect((await agent.post("/api/goals").send({ name: "Watch", price: "abc" })).status).toBe(400);
});

test("savings fill the goals in order, and each shows what is still needed", async () => {
  const agent = await setup("30000");
  await add(agent, "Watch", "20000");
  await add(agent, "Bike", "40000");
  await add(agent, "Phone", "10000");

  const { goals, balancePaise } = (await agent.get("/api/goals")).body;
  expect(balancePaise).toBe(rs(30000));
  expect(goals.map((g) => [g.name, g.savedPaise, g.neededPaise, g.funded])).toEqual([
    ["Watch", rs(20000), 0, true],
    ["Bike", rs(10000), rs(30000), false],
    ["Phone", 0, rs(10000), false],
  ]);
});

test("months to go uses the monthly saving target, and is null without one", async () => {
  const agent = await setup("0", "3000");
  await add(agent, "Bike", "10000");
  let goal = (await agent.get("/api/goals")).body.goals[0];
  expect(goal.monthsToGo).toBe(4); // 10,000 / 3,000, rounded up

  const none = await setup();
  await add(none, "Bike", "10000");
  goal = (await none.get("/api/goals")).body.goals[0];
  expect(goal.monthsToGo).toBeNull();
});

test("savings that already cover this month's overspending are not counted for goals", async () => {
  const agent = await setup("5400");
  await add(agent, "Watch", "5000");
  const reserved = rs(4628);
  const res = (await agent.get(`/api/goals?reserved=${reserved}`)).body;
  expect(res.availablePaise).toBe(rs(772));
  expect(res.goals[0]).toMatchObject({ savedPaise: rs(772), neededPaise: rs(4228), funded: false });
  // nonsense values are ignored
  expect((await agent.get("/api/goals?reserved=abc")).body.availablePaise).toBe(rs(5400));
  expect((await agent.get("/api/goals?reserved=-5")).body.availablePaise).toBe(rs(5400));
});

test("moving a goal up changes who is filled first", async () => {
  const agent = await setup("10000");
  await add(agent, "Watch", "8000");
  const bike = await add(agent, "Bike", "8000");
  await agent.post(`/api/goals/${bike}/move`).send({ direction: "up" });
  const goals = (await agent.get("/api/goals")).body.goals;
  expect(goals.map((g) => g.name)).toEqual(["Bike", "Watch"]);
  expect(goals[0].funded).toBe(true);
  expect(goals[1].savedPaise).toBe(rs(2000));
  // moving the first one up does nothing, and a bad direction is refused
  await agent.post(`/api/goals/${bike}/move`).send({ direction: "up" });
  expect((await agent.get("/api/goals")).body.goals[0].name).toBe("Bike");
  expect((await agent.post(`/api/goals/${bike}/move`).send({ direction: "left" })).status).toBe(400);
});

test("buying a funded goal takes its price out of savings and shows in history", async () => {
  const agent = await setup("30000");
  const watch = await add(agent, "Watch", "20000");
  await add(agent, "Bike", "40000");

  const res = await agent.post(`/api/goals/${watch}/buy`).send({ boughtOn: "2026-12-10" });
  expect(res.status).toBe(200);
  expect(res.body.balancePaise).toBe(rs(10000));
  expect(res.body.goals.map((g) => g.name)).toEqual(["Bike"]);
  expect(res.body.goals[0].savedPaise).toBe(rs(10000)); // the rest now goes to the bike
  expect(res.body.bought).toEqual([expect.objectContaining({ name: "Watch", boughtOn: "2026-12-10" })]);

  const history = (await agent.get("/api/history?month=2026-12")).body.items;
  expect(history).toContainEqual(
    expect.objectContaining({ type: "savings_out", amountPaise: rs(20000), note: "Bought: Watch" })
  );
});

test("a goal that savings do not fully cover cannot be bought, and nothing is taken", async () => {
  const agent = await setup("5000");
  const bike = await add(agent, "Bike", "40000");
  const res = await agent.post(`/api/goals/${bike}/buy`).send({});
  expect(res.status).toBe(400);
  expect(res.body.neededPaise).toBe(rs(35000));
  expect((await agent.get("/api/savings")).body.balancePaise).toBe(rs(5000));
});

test("buying twice takes the money once", async () => {
  const agent = await setup("30000");
  const watch = await add(agent, "Watch", "20000");
  expect((await agent.post(`/api/goals/${watch}/buy`).send({})).status).toBe(200);
  expect((await agent.post(`/api/goals/${watch}/buy`).send({})).status).toBe(404);
  expect((await agent.get("/api/savings")).body.balancePaise).toBe(rs(10000));
});

test("savings reserved for overspending cannot be used to buy", async () => {
  const agent = await setup("5400");
  const watch = await add(agent, "Watch", "5000");
  const res = await agent.post(`/api/goals/${watch}/buy`).send({ reserved: rs(4628) });
  expect(res.status).toBe(400);
  expect((await agent.get("/api/savings")).body.balancePaise).toBe(rs(5400));
});

test("a bad bought-on date is refused", async () => {
  const agent = await setup("30000");
  const watch = await add(agent, "Watch", "20000");
  expect((await agent.post(`/api/goals/${watch}/buy`).send({ boughtOn: "10-12-2026" })).status).toBe(400);
});

test("edit and delete work, and a bought goal cannot be edited", async () => {
  const agent = await setup("30000");
  const watch = await add(agent, "Watch", "20000");
  expect((await agent.put(`/api/goals/${watch}`).send({ name: "Smart watch", price: "25000" })).status).toBe(200);
  expect((await agent.get("/api/goals")).body.goals[0]).toMatchObject({ name: "Smart watch", pricePaise: rs(25000) });

  await agent.post(`/api/goals/${watch}/buy`).send({});
  expect((await agent.put(`/api/goals/${watch}`).send({ name: "x", price: "1" })).status).toBe(404);

  const other = await add(agent, "Bike", "100");
  expect((await agent.delete(`/api/goals/${other}`)).status).toBe(200);
  expect((await agent.delete(`/api/goals/${other}`)).status).toBe(404);
});

test("nobody else can see, change, move or buy my goals", async () => {
  const mine = await setup("30000");
  const watch = await add(mine, "Watch", "20000");
  const other = await setup("30000");

  expect((await other.get("/api/goals")).body.goals).toEqual([]);
  expect((await other.put(`/api/goals/${watch}`).send({ name: "x", price: "1" })).status).toBe(404);
  expect((await other.post(`/api/goals/${watch}/move`).send({ direction: "up" })).status).toBe(404);
  expect((await other.post(`/api/goals/${watch}/buy`).send({})).status).toBe(404);
  expect((await other.delete(`/api/goals/${watch}`)).status).toBe(404);
  expect((await mine.get("/api/goals")).body.goals).toHaveLength(1);
});

test("needs a login", async () => {
  const request = require("supertest");
  expect((await request(app).get("/api/goals")).status).toBe(401);
});