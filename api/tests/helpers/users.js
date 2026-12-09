const request = require("supertest");

let counter = 0;

// Registers a new user and returns { agent, user }. The agent keeps the login cookie,
// so every call it makes is "from" that user.
async function signUp(app, name = "Test User") {
  counter += 1;
  const agent = request.agent(app);
  const res = await agent
    .post("/api/auth/register")
    .send({ name, email: `user${counter}@example.com`, password: "Passw0rd!long" });
  if (res.status !== 201) throw new Error(`signUp failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, user: res.body.user };
}

module.exports = { signUp };