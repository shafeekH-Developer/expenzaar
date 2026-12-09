jest.mock("../src/db", () => require("./helpers/db"));

const request = require("supertest");
const app = require("../src/app");

const good = { name: "Shafeek", email: "Shafeek@Example.com", password: "Passw0rd!long" };

describe("registration", () => {
  test("creates an account, logs in with an HTTP-only cookie, and never returns the password", async () => {
    const res = await request(app).post("/api/auth/register").send(good);
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ name: "Shafeek", email: "shafeek@example.com" });
    expect(JSON.stringify(res.body)).not.toMatch(/password|hash/i);

    const cookie = res.headers["set-cookie"].join(";");
    expect(cookie).toMatch(/et_token=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
  });

  test("refuses a second account with the same email, in any letter case", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...good, email: "SHAFEEK@example.com" });
    expect(res.status).toBe(409);
    expect(res.body.fields.email).toBeDefined();
  });

  test.each([
    ["short password", { password: "Ab1" }, "password"],
    ["no number", { password: "onlyletters" }, "password"],
    ["no letter", { password: "12345678" }, "password"],
    ["too long for bcrypt", { password: "a1".repeat(40) }, "password"],
    ["bad email", { email: "not-an-email" }, "email"],
    ["empty name", { name: "   " }, "name"],
  ])("rejects %s", async (_label, change, field) => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...good, email: "other@example.com", ...change });
    expect(res.status).toBe(400);
    expect(res.body.fields[field]).toBeDefined();
  });

  test("rejects a body that is not an object of strings", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ name: ["a"], email: { $ne: 1 }, password: 12345678 });
    expect(res.status).toBe(400);
  });
});

describe("login, session and logout", () => {
  test("logs in with the right password (email is not case sensitive)", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "SHAFEEK@example.com", password: good.password });
    expect(res.status).toBe(200);
    expect(res.headers["set-cookie"].join(";")).toMatch(/et_token=/);
  });

  test("gives the same message for a wrong password and an unknown email", async () => {
    const wrongPassword = await request(app)
      .post("/api/auth/login")
      .send({ email: "shafeek@example.com", password: "WrongPass1" });
    const unknownEmail = await request(app)
      .post("/api/auth/login")
      .send({ email: "nobody@example.com", password: "WrongPass1" });
    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
  });

  test("/me needs a login", async () => {
    const res = await request(app).get("/api/auth/me");
    expect(res.status).toBe(401);
  });

  test("/me works with the cookie, and logout clears it", async () => {
    const agent = request.agent(app);
    await agent.post("/api/auth/login").send({ email: good.email, password: good.password });

    const me = await agent.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe("shafeek@example.com");

    const out = await agent.post("/api/auth/logout");
    expect(out.status).toBe(200);
    expect((await agent.get("/api/auth/me")).status).toBe(401);
  });

  test("a forged or garbage token is refused", async () => {
    const res = await request(app).get("/api/auth/me").set("Cookie", "et_token=not.a.real.token");
    expect(res.status).toBe(401);
  });

  test("every data route refuses visitors who are not logged in", async () => {
    for (const path of ["incomes", "bills", "expenses", "savings", "dues"]) {
      const res = await request(app).get(`/api/${path}`);
      expect([path, res.status]).toEqual([path, 401]);
    }
    expect((await request(app).get("/api/summary?today=2026-12-09")).status).toBe(401);
    expect((await request(app).patch("/api/settings").send({})).status).toBe(401);
  });
});