import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import Database from "better-sqlite3";
import { aplicarMigration022BotConversa } from "./022_bot_conversa";

function banco() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE schema_migrations (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      applied_at TEXT NOT NULL
    );
    CREATE TABLE bot_usuario (
      id TEXT PRIMARY KEY
    );
  `);
  return db;
}

test("022 duas vezes cria a conversa e não duplica a migration", () => {
  const fonte = readFileSync(new URL("./022_bot_conversa.ts", import.meta.url), "utf8");
  assert.equal(/DROP\s+TABLE/i.test(fonte), false);
  assert.equal(/DELETE\s+FROM/i.test(fonte), false);
  assert.equal(fonte.includes("CREATE TABLE IF NOT EXISTS"), true);
  assert.equal(fonte.includes("CREATE INDEX IF NOT EXISTS"), true);

  const db = banco();
  aplicarMigration022BotConversa(db);
  aplicarMigration022BotConversa(db);
  const n = db.prepare("SELECT COUNT(*) n FROM schema_migrations WHERE name = '022_bot_conversa'").get() as { n: number };
  assert.equal(n.n, 1);
  const tabelas = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('bot_conversa', 'bot_conversa_contador') ORDER BY name")
    .all() as Array<{ name: string }>;
  assert.deepEqual(
    tabelas.map((t) => t.name),
    ["bot_conversa", "bot_conversa_contador"],
  );
  const indices = db
    .prepare(
      `SELECT name FROM sqlite_master
       WHERE type = 'index' AND tbl_name = 'bot_conversa' AND name NOT LIKE 'sqlite_%'
       ORDER BY name`,
    )
    .all() as Array<{ name: string }>;
  assert.deepEqual(
    indices.map((i) => i.name),
    ["idx_bot_conversa_bloqueio", "idx_bot_conversa_criado", "idx_bot_conversa_usuario_criado"],
  );
  const usuarioCriado = indices.some((i) => i.name === "idx_bot_conversa_usuario_criado");
  assert.equal(usuarioCriado, true);
  db.close();
});
