/**
 * 023 — Trava e auditoria do relatório semanal de manutenções vencidas.
 * 022 fica na branch da conversa do bot (PR 38), ainda fora da main,
 * no mesmo espírito da 011 reservada.
 * Aditiva e idempotente: CREATE IF NOT EXISTS e ALTER ADD COLUMN se a tabela
 * já existia sem `tentativas` / `atualizado_em`. Sem DROP, DELETE ou TRUNCATE.
 * Não há coluna de telefone completo.
 */
import type Database from "better-sqlite3";

export const MIGRATION_RELATORIO_VENCIDOS = "023_relatorio_vencidos";

export function aplicarMigration023RelatorioVencidos(db: Database.Database, nome = MIGRATION_RELATORIO_VENCIDOS) {
  const tx = db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS relatorio_vencidos_envio (
        slot TEXT PRIMARY KEY,
        criado_em TEXT NOT NULL,
        partes INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL CHECK (status IN ('reservado', 'enviado', 'erro')),
        erro TEXT,
        telefone_mascarado TEXT NOT NULL,
        tentativas INTEGER NOT NULL DEFAULT 0,
        atualizado_em TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_relatorio_vencidos_envio_criado
        ON relatorio_vencidos_envio (criado_em);
    `);
    const colunas = db.prepare("PRAGMA table_info(relatorio_vencidos_envio)").all() as Array<{ name: string }>;
    const nomes = new Set(colunas.map((coluna) => coluna.name));
    if (!nomes.has("tentativas")) {
      db.exec("ALTER TABLE relatorio_vencidos_envio ADD COLUMN tentativas INTEGER NOT NULL DEFAULT 0");
    }
    if (!nomes.has("atualizado_em")) {
      db.exec("ALTER TABLE relatorio_vencidos_envio ADD COLUMN atualizado_em TEXT");
    }
    const aplicada = db.prepare("SELECT id FROM schema_migrations WHERE name = ?").get(nome);
    if (!aplicada) {
      db.prepare("INSERT INTO schema_migrations (id, name, applied_at) VALUES (23, ?, ?)").run(
        nome,
        new Date().toISOString(),
      );
    }
  });
  tx();
}
