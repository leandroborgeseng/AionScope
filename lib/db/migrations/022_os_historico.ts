/**
 * 022 — Histórico próprio de OS (Ciclo de vida, janela de 36 meses).
 * Aditiva: só CREATE TABLE/INDEX IF NOT EXISTS. Nunca apaga nem recria linhas.
 * Guarda só o necessário para contar (OS, Tag, Abertura, tipos); sem responsável nem custo.
 */
import type Database from "better-sqlite3";

export const MIGRATION_OS_HISTORICO = "022_os_historico";

export function aplicarMigration022OsHistorico(db: Database.Database, nome = MIGRATION_OS_HISTORICO) {
  const tx = db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS os_historico (
        os_key TEXT PRIMARY KEY,
        tag TEXT NOT NULL,
        abertura TEXT NOT NULL,
        abertura_ms INTEGER NOT NULL,
        tipo_manutencao TEXT NOT NULL DEFAULT '',
        tipo TEXT NOT NULL DEFAULT '',
        primeira_vez_em TEXT NOT NULL,
        atualizado_em TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_os_historico_abertura ON os_historico (abertura_ms);
      CREATE TABLE IF NOT EXISTS os_historico_meta (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        primeira_carga_em TEXT NOT NULL,
        ultima_carga_em TEXT NOT NULL
      );
    `);
    const aplicada = db.prepare("SELECT id FROM schema_migrations WHERE name = ?").get(nome);
    if (!aplicada) {
      db.prepare("INSERT INTO schema_migrations (id, name, applied_at) VALUES (22, ?, ?)").run(
        nome,
        new Date().toISOString(),
      );
    }
  });
  tx();
}
