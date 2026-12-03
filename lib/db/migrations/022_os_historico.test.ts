import assert from "node:assert/strict";
import { test } from "node:test";
import Database from "better-sqlite3";
import { aplicarMigration022OsHistorico } from "./022_os_historico";

function banco() {
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, applied_at TEXT NOT NULL);`);
  return db;
}

test("022 é idempotente, aditiva e preserva linhas já gravadas", () => {
  const db = banco();
  aplicarMigration022OsHistorico(db);
  db.prepare(
    "INSERT INTO os_historico (os_key, tag, abertura, abertura_ms, primeira_vez_em, atualizado_em) VALUES ('1','T','01/01/2025 10:00:00',1,'x','x')",
  ).run();
  aplicarMigration022OsHistorico(db);
  const n = db.prepare("SELECT COUNT(*) n FROM schema_migrations WHERE name = '022_os_historico'").get() as { n: number };
  assert.equal(n.n, 1);
  const linhas = db.prepare("SELECT COUNT(*) n FROM os_historico").get() as { n: number };
  assert.equal(linhas.n, 1);
  db.close();
});

test("022 não contém DROP nem DELETE", async () => {
  const { readFileSync } = await import("node:fs");
  const fonte = readFileSync(new URL("./022_os_historico.ts", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(fonte, /\b(DROP|DELETE|TRUNCATE)\b/i);
});
