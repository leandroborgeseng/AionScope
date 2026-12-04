/**
 * 022 — Histórico da conversa do bot.
 * Aditiva: só CREATE TABLE/INDEX IF NOT EXISTS. Sem DROP e sem DELETE.
 * A limpeza da retenção e o "Excluir cadastro" apagam em runtime, não aqui.
 * Telefone e nome não são copiados: ficam no cadastro, por usuario_id.
 */
import type Database from "better-sqlite3";

export const MIGRATION_BOT_CONVERSA = "022_bot_conversa";

export function aplicarMigration022BotConversa(db: Database.Database, nome = MIGRATION_BOT_CONVERSA) {
  const tx = db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS bot_conversa (
        id TEXT PRIMARY KEY,
        criado_em TEXT NOT NULL,
        usuario_id TEXT NOT NULL,
        setor TEXT,
        pergunta TEXT NOT NULL,
        resposta TEXT,
        respondida_em TEXT,
        tokens_entrada INTEGER,
        tokens_saida INTEGER,
        modelo TEXT,
        bloqueio TEXT NOT NULL CHECK (bloqueio IN ('nenhum', 'guardrail', 'permissao', 'limite')),
        tipo TEXT NOT NULL CHECK (tipo IN ('pergunta', 'menu')),
        decisao TEXT NOT NULL CHECK (decisao IN ('permitido', 'fora_escopo', 'limite', 'menu')),
        FOREIGN KEY (usuario_id) REFERENCES bot_usuario(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_bot_conversa_usuario_criado ON bot_conversa (usuario_id, criado_em);
      CREATE INDEX IF NOT EXISTS idx_bot_conversa_criado ON bot_conversa (criado_em);
      CREATE INDEX IF NOT EXISTS idx_bot_conversa_bloqueio ON bot_conversa (bloqueio, criado_em);

      CREATE TABLE IF NOT EXISTS bot_conversa_contador (
        motivo TEXT PRIMARY KEY CHECK (motivo IN ('nao_cadastrado')),
        total INTEGER NOT NULL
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
