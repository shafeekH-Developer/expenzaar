// A throw-away in-memory PostgreSQL (pg-mem) with the real schema, used instead of Neon.
// Each test file gets its own empty database.
const fs = require("fs");
const path = require("path");
const { newDb } = require("pg-mem");

const mem = newDb();
mem.public.none(fs.readFileSync(path.join(__dirname, "../../db/schema.sql"), "utf8"));

const { Pool } = mem.adapters.createPg();
module.exports = new Pool();