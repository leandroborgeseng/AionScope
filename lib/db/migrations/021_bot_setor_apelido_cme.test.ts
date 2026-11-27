import assert from "node:assert/strict";
import { test } from "node:test";
import Database from "better-sqlite3";
import { aplicarMigration019BotSetorApelido } from "./019_bot_setor_apelido";
import { aplicarMigration021BotSetorApelidoCme } from "./021_bot_setor_apelido_cme";

function banco() {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE schema_migrations (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      applied_at TEXT NOT NULL
    );
  `);
  return db;
}

test("021 duas vezes grava o apelido CME e não duplica a migration", () => {
  const db = banco();
  aplicarMigration019BotSetorApelido(db);
  aplicarMigration021BotSetorApelidoCme(db);
  aplicarMigration021BotSetorApelidoCme(db);
  const n = db.prepare("SELECT COUNT(*) n FROM schema_migrations WHERE name = '021_bot_setor_apelido_cme'").get() as { n: number };
  assert.equal(n.n, 1);
  const linhas = db
    .prepare("SELECT apelido, nome FROM bot_setor_apelido ORDER BY apelido, nome")
    .all() as Array<{ apelido: string; nome: string }>;
  assert.deepEqual(linhas, [
    { apelido: "CC", nome: "Centro Cirúrgico" },
    { apelido: "CME", nome: "CENTRAL DE MATERIAIS E ESTERILIZAÇÃO" },
  ]);
  db.prepare("DELETE FROM bot_setor_apelido WHERE apelido = 'CME'").run();
  aplicarMigration021BotSetorApelidoCme(db);
  const depois = db.prepare("SELECT apelido FROM bot_setor_apelido WHERE apelido = 'CME'").all();
  assert.deepEqual(depois, []);
  db.close();
});
