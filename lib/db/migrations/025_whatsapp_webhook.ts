/**
 * 025 — Idempotência do webhook da WhatsApp Cloud API.
 * Aditiva: só CREATE TABLE/INDEX IF NOT EXISTS. Sem DROP e sem DELETE.
 * Guarda só o id da mensagem (wamid) e quando chegou. Não guarda telefone nem texto.
 */
import type Database from "better-sqlite3";

export const MIGRATION_WHATSAPP_WEBHOOK = "025_whatsapp_webhook";

export function aplicarMigration025WhatsappWebhook(db: Database.Database, nome = MIGRATION_WHATSAPP_WEBHOOK) {
  const tx = db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS whatsapp_webhook_mensagem (
        wamid TEXT PRIMARY KEY,
        recebido_em TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_whatsapp_webhook_mensagem_recebido
        ON whatsapp_webhook_mensagem (recebido_em);
    `);
    const aplicada = db.prepare("SELECT id FROM schema_migrations WHERE name = ?").get(nome);
    if (!aplicada) {
      db.prepare("INSERT INTO schema_migrations (id, name, applied_at) VALUES (25, ?, ?)").run(
        nome,
        new Date().toISOString(),
      );
    }
  });
  tx();
}
