import assert from "node:assert/strict";
import { test } from "node:test";
import Database from "better-sqlite3";
import { aplicarMigration025WhatsappWebhook } from "./025_whatsapp_webhook";

function banco() {
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, applied_at TEXT NOT NULL);`);
  return db;
}

test("025 é idempotente, aditiva e preserva linhas já gravadas", () => {
  const db = banco();
  aplicarMigration025WhatsappWebhook(db);
  db.prepare("INSERT INTO whatsapp_webhook_mensagem (wamid, recebido_em) VALUES ('wamid.zzteste', 'x')").run();
  aplicarMigration025WhatsappWebhook(db);
  const n = db.prepare("SELECT COUNT(*) n FROM schema_migrations WHERE name = '025_whatsapp_webhook'").get() as { n: number };
  assert.equal(n.n, 1);
  const linhas = db.prepare("SELECT COUNT(*) n FROM whatsapp_webhook_mensagem").get() as { n: number };
  assert.equal(linhas.n, 1);
  db.close();
});

test("025 não contém DROP nem DELETE", async () => {
  const { readFileSync } = await import("node:fs");
  const fonte = readFileSync(new URL("./025_whatsapp_webhook.ts", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(fonte, /\b(DROP|DELETE|TRUNCATE)\b/i);
});
