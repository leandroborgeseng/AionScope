import assert from "node:assert/strict";
import { test } from "node:test";
import Database from "better-sqlite3";
import { aplicarMigration023RelatorioVencidos } from "./023_relatorio_vencidos";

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

test("023 cria a trava do relatório e não duplica a migration", () => {
  const db = banco();
  aplicarMigration023RelatorioVencidos(db);
  aplicarMigration023RelatorioVencidos(db);
  const n = db.prepare("SELECT COUNT(*) n FROM schema_migrations WHERE name = '023_relatorio_vencidos'").get() as {
    n: number;
  };
  assert.equal(n.n, 1);
  const cols = db.prepare("PRAGMA table_info(relatorio_vencidos_envio)").all() as Array<{ name: string }>;
  assert.deepEqual(
    cols.map((coluna) => coluna.name),
    ["slot", "criado_em", "partes", "status", "erro", "telefone_mascarado", "tentativas", "atualizado_em"],
  );
  const sql = db.prepare("SELECT sql FROM sqlite_master WHERE name = 'relatorio_vencidos_envio'").get() as { sql: string };
  assert.match(sql.sql, /CREATE TABLE/);
  assert.equal(sql.sql.includes("DROP"), false);
  assert.equal(/telefone(?!_mascarado)/.test(sql.sql), false);
  assert.equal(sql.sql.toLowerCase().includes("destino"), false);
  db.prepare(
    `INSERT INTO relatorio_vencidos_envio (slot, criado_em, partes, status, telefone_mascarado)
     VALUES ('2026-12-01', '2026-12-01T12:00:00.000Z', 1, 'enviado', '***-****-1234')`,
  ).run();
  assert.throws(() =>
    db
      .prepare(
        `INSERT INTO relatorio_vencidos_envio (slot, criado_em, partes, status, telefone_mascarado)
         VALUES ('2026-12-01', '2026-12-01T12:00:01.000Z', 1, 'enviado', '***-****-9999')`,
      )
      .run(),
  );
  db.close();
});

test("023 acrescenta tentativas numa tabela antiga sem apagar a linha", () => {
  const db = banco();
  db.exec(`
    CREATE TABLE relatorio_vencidos_envio (
      slot TEXT PRIMARY KEY,
      criado_em TEXT NOT NULL,
      partes INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      erro TEXT,
      telefone_mascarado TEXT NOT NULL
    );
  `);
  db.prepare(
    `INSERT INTO relatorio_vencidos_envio (slot, criado_em, partes, status, telefone_mascarado)
     VALUES ('2026-12-01', '2026-12-01T12:00:00.000Z', 1, 'enviado', '***-****-1234')`,
  ).run();
  aplicarMigration023RelatorioVencidos(db);
  const linha = db.prepare("SELECT status, partes, tentativas, atualizado_em FROM relatorio_vencidos_envio").get() as {
    status: string;
    partes: number;
    tentativas: number;
    atualizado_em: string | null;
  };
  assert.equal(linha.status, "enviado");
  assert.equal(linha.partes, 1);
  assert.equal(linha.tentativas, 0);
  assert.equal(linha.atualizado_em, null);
  const sql = db.prepare("SELECT group_concat(sql, ' ') texto FROM sqlite_master").get() as { texto: string };
  assert.equal(/drop|delete|truncate/i.test(sql.texto), false);
  db.close();
});
