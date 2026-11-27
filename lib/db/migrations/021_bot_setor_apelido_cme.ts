/**
 * 021 — Apelido CME da API do bot.
 * Aditiva: insere CME → CENTRAL DE MATERIAIS E ESTERILIZAÇÃO na primeira aplicação.
 * Apagar essa linha não a recria no próximo boot.
 */
import type Database from "better-sqlite3";

export const MIGRATION_BOT_SETOR_APELIDO_CME = "021_bot_setor_apelido_cme";

export function aplicarMigration021BotSetorApelidoCme(db: Database.Database, nome = MIGRATION_BOT_SETOR_APELIDO_CME) {
  const tx = db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS bot_setor_apelido (
        apelido TEXT NOT NULL,
        nome TEXT NOT NULL,
        PRIMARY KEY (apelido, nome)
      );
    `);
    const aplicada = db.prepare("SELECT id FROM schema_migrations WHERE name = ?").get(nome);
    if (!aplicada) {
      db.prepare(
        `INSERT INTO bot_setor_apelido (apelido, nome)
         SELECT 'CME', 'CENTRAL DE MATERIAIS E ESTERILIZAÇÃO'
         WHERE NOT EXISTS (
           SELECT 1 FROM bot_setor_apelido WHERE apelido = 'CME' AND nome = 'CENTRAL DE MATERIAIS E ESTERILIZAÇÃO'
         )`,
      ).run();
      db.prepare("INSERT INTO schema_migrations (id, name, applied_at) VALUES (21, ?, ?)").run(
        nome,
        new Date().toISOString(),
      );
    }
  });
  tx();
}
