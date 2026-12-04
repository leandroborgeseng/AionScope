import Database from "better-sqlite3";
import { accessSync, constants, readFileSync } from "fs";
import path from "path";
import { resolveDatabasePath } from "./path";
import {
  MIGRATION_COMPRAS_EMAIL,
  MIGRATION_CONTRATOS_PROPRIOS,
  MIGRATION_NAME,
  MIGRATION_ORDENS_COMPRA,
  MIGRATION_ORDENS_COMPRA_DUPLICADA,
  MIGRATION_ORDENS_COMPRA_ENTREGA,
  MIGRATION_ORDENS_COMPRA_FORA_ESCOPO,
  MIGRATION_ORDEM_ANEXOS,
  MIGRATION_SALA_MANUAL,
  SCHEMA_SQL,
} from "./schema";
import { aplicarMigration009ContratosProprios } from "./migrations/009_contratos_proprios";
import { aplicarMigration010ContratosInativadoEm } from "./migrations/010_contratos_inativado_em";
import { aplicarMigration012PbiCache } from "./migrations/012_pbi_cache";
import { aplicarMigration013ContratosSuspensao } from "./migrations/013_contratos_suspensao";
import { aplicarMigration014ParqueHistorico } from "./migrations/014_parque_historico";
import { aplicarMigration015BotUsuario } from "./migrations/015_bot_usuario";
import { aplicarMigration016BotEntrega } from "./migrations/016_bot_entrega";
import { aplicarMigration017BotConvite } from "./migrations/017_bot_convite";
import { aplicarMigration018BotApiAuditoria } from "./migrations/018_bot_api_auditoria";
import { aplicarMigration019BotSetorApelido } from "./migrations/019_bot_setor_apelido";
import { aplicarMigration020PainelSessaoRevogacao } from "./migrations/020_painel_sessao_revogacao";
import { aplicarMigration021BotSetorApelidoCme } from "./migrations/021_bot_setor_apelido_cme";
import { aplicarMigration022BotConversa } from "./migrations/022_bot_conversa";
import { aplicarMigration023RelatorioVencidos } from "./migrations/023_relatorio_vencidos";
import { aplicarMigration024OsHistorico } from "./migrations/024_os_historico";
import { aplicarMigration025WhatsappWebhook } from "./migrations/025_whatsapp_webhook";

declare global {
  // eslint-disable-next-line no-var
  var __aionSqlite: Database.Database | undefined;
}

function tryReadJson<T>(filePath: string): T | null {
  try {
    accessSync(filePath, constants.R_OK);
    return JSON.parse(readFileSync(filePath, "utf8")) as T;
  } catch {
    return null;
  }
}

function seedFromJsonFiles(db: Database.Database) {
  const dataDir = path.join(process.cwd(), "data");

  const parqueRow = db.prepare("SELECT id FROM parque_meta WHERE id = 1").get();
  if (!parqueRow) {
    type ParqueJson = {
      valorSubstituicaoManual?: number | null;
      valorApi?: number | null;
      fonte?: string | null;
      escopo?: string | null;
      atualizadoEm?: string | null;
      atualizadoPor?: string | null;
      valorManualReferencia?: number | null;
      notas?: string | null;
    };
    const parque = tryReadJson<ParqueJson>(path.join(dataDir, "parque.json"));
    db.prepare(
      `INSERT INTO parque_meta (
        id, valor_manual, valor_api, escopo, fonte, atualizado_em, atualizado_por,
        valor_manual_referencia, notas
      ) VALUES (1, @valor_manual, @valor_api, @escopo, @fonte, @atualizado_em, @atualizado_por,
        @valor_manual_referencia, @notas)`,
    ).run({
      valor_manual:
        parque?.valorSubstituicaoManual != null && Number.isFinite(parque.valorSubstituicaoManual)
          ? parque.valorSubstituicaoManual
          : null,
      valor_api:
        parque?.valorApi != null && Number.isFinite(parque.valorApi) ? parque.valorApi : null,
      escopo: parque?.escopo === "medicos" ? "medicos" : "todos",
      fonte: parque?.fonte === "manual" ? "manual" : "api",
      atualizado_em: typeof parque?.atualizadoEm === "string" ? parque.atualizadoEm : null,
      atualizado_por: typeof parque?.atualizadoPor === "string" ? parque.atualizadoPor : null,
      valor_manual_referencia:
        parque?.valorManualReferencia != null && Number.isFinite(parque.valorManualReferencia)
          ? parque.valorManualReferencia
          : null,
      notas: typeof parque?.notas === "string" ? parque.notas : null,
    });
  }

  const countRow = db.prepare("SELECT COUNT(*) AS n FROM contratos").get() as { n: number };
  if (countRow.n === 0) {
    type ContratosJson = {
      contratos?: Array<{
        id: string;
        nome: string;
        fornecedor?: string;
        valorMensal: number;
        inicio?: string | null;
        fim?: string | null;
        ativo: boolean;
        observacao?: string;
      }>;
    };
    const file = tryReadJson<ContratosJson>(path.join(dataDir, "contratos.json"));
    const list = Array.isArray(file?.contratos) ? file.contratos : [];
    if (list.length) {
      const now = new Date().toISOString();
      const insert = db.prepare(
        `INSERT INTO contratos (
          id, nome, fornecedor, valor_mensal, inicio, fim, ativo, observacao, created_at, updated_at
        ) VALUES (
          @id, @nome, @fornecedor, @valor_mensal, @inicio, @fim, @ativo, @observacao, @created_at, @updated_at
        )`,
      );
      const tx = db.transaction(() => {
        for (const c of list) {
          insert.run({
            id: c.id,
            nome: c.nome,
            fornecedor: c.fornecedor ?? null,
            valor_mensal: c.valorMensal,
            inicio: c.inicio ?? null,
            fim: c.fim ?? null,
            ativo: c.ativo ? 1 : 0,
            observacao: c.observacao ?? null,
            created_at: now,
            updated_at: now,
          });
        }
      });
      tx();
    }
  }
}

function migrate(db: Database.Database) {
  db.exec(SCHEMA_SQL);
  const applied = db
    .prepare("SELECT id FROM schema_migrations WHERE name = ?")
    .get(MIGRATION_NAME);
  if (!applied) {
    seedFromJsonFiles(db);
    db.prepare("INSERT INTO schema_migrations (id, name, applied_at) VALUES (1, ?, ?)").run(
      MIGRATION_NAME,
      new Date().toISOString(),
    );
  } else {
    // Garante linha singleton mesmo se migration já rodou sem seed completo.
    const parqueRow = db.prepare("SELECT id FROM parque_meta WHERE id = 1").get();
    if (!parqueRow) {
      seedFromJsonFiles(db);
    }
  }

  const salaManual = db
    .prepare("SELECT id FROM schema_migrations WHERE name = ?")
    .get(MIGRATION_SALA_MANUAL);
  if (!salaManual) {
    db.prepare("INSERT INTO schema_migrations (id, name, applied_at) VALUES (2, ?, ?)").run(
      MIGRATION_SALA_MANUAL,
      new Date().toISOString(),
    );
  }

  const comprasEmail = db
    .prepare("SELECT id FROM schema_migrations WHERE name = ?")
    .get(MIGRATION_COMPRAS_EMAIL);
  if (!comprasEmail) {
    db.prepare("INSERT INTO schema_migrations (id, name, applied_at) VALUES (3, ?, ?)").run(
      MIGRATION_COMPRAS_EMAIL,
      new Date().toISOString(),
    );
  }

  const ordensCompra = db
    .prepare("SELECT id FROM schema_migrations WHERE name = ?")
    .get(MIGRATION_ORDENS_COMPRA);
  if (!ordensCompra) {
    db.prepare("INSERT INTO schema_migrations (id, name, applied_at) VALUES (4, ?, ?)").run(
      MIGRATION_ORDENS_COMPRA,
      new Date().toISOString(),
    );
  }

  const ordensEntrega = db
    .prepare("SELECT id FROM schema_migrations WHERE name = ?")
    .get(MIGRATION_ORDENS_COMPRA_ENTREGA);
  if (!ordensEntrega) {
    const cols = db.prepare("PRAGMA table_info(ordens_compra)").all() as Array<{ name: string }>;
    const nomes = new Set(cols.map((c) => c.name));
    if (!nomes.has("data_entrega")) {
      db.exec("ALTER TABLE ordens_compra ADD COLUMN data_entrega TEXT");
    }
    if (!nomes.has("itens_entregues")) {
      db.exec("ALTER TABLE ordens_compra ADD COLUMN itens_entregues TEXT");
    }
    db.exec("CREATE INDEX IF NOT EXISTS idx_ordens_compra_entrega ON ordens_compra (data_entrega)");
    db.prepare("INSERT INTO schema_migrations (id, name, applied_at) VALUES (5, ?, ?)").run(
      MIGRATION_ORDENS_COMPRA_ENTREGA,
      new Date().toISOString(),
    );
  }

  const ordensForaEscopo = db
    .prepare("SELECT id FROM schema_migrations WHERE name = ?")
    .get(MIGRATION_ORDENS_COMPRA_FORA_ESCOPO);
  if (!ordensForaEscopo) {
    const cols = db.prepare("PRAGMA table_info(ordens_compra)").all() as Array<{ name: string }>;
    const nomes = new Set(cols.map((c) => c.name));
    if (!nomes.has("motivo_exclusao")) {
      db.exec("ALTER TABLE ordens_compra ADD COLUMN motivo_exclusao TEXT");
    }
    db.exec("CREATE INDEX IF NOT EXISTS idx_ordens_compra_status ON ordens_compra (status)");
    db.prepare("INSERT INTO schema_migrations (id, name, applied_at) VALUES (6, ?, ?)").run(
      MIGRATION_ORDENS_COMPRA_FORA_ESCOPO,
      new Date().toISOString(),
    );
  }

  const ordensDuplicada = db
    .prepare("SELECT id FROM schema_migrations WHERE name = ?")
    .get(MIGRATION_ORDENS_COMPRA_DUPLICADA);
  if (!ordensDuplicada) {
    // Status duplicada é enum na app (sem coluna nova); índice de status já existe em 006.
    db.prepare("INSERT INTO schema_migrations (id, name, applied_at) VALUES (7, ?, ?)").run(
      MIGRATION_ORDENS_COMPRA_DUPLICADA,
      new Date().toISOString(),
    );
  }

  const ordemAnexos = db
    .prepare("SELECT id FROM schema_migrations WHERE name = ?")
    .get(MIGRATION_ORDEM_ANEXOS);
  if (!ordemAnexos) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS ordem_anexos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        numero_ordem TEXT NOT NULL,
        nome_original TEXT NOT NULL,
        content_type TEXT NOT NULL,
        tamanho INTEGER NOT NULL,
        caminho_relativo TEXT NOT NULL,
        fonte TEXT NOT NULL DEFAULT 'manual',
        email_message_id TEXT,
        descricao TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY (numero_ordem) REFERENCES ordens_compra (numero_ordem) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_ordem_anexos_ordem ON ordem_anexos (numero_ordem);
    `);
    const cols = db.prepare("PRAGMA table_info(ordem_anexos)").all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === "descricao")) {
      db.exec("ALTER TABLE ordem_anexos ADD COLUMN descricao TEXT");
    }
    db.prepare("INSERT INTO schema_migrations (id, name, applied_at) VALUES (8, ?, ?)").run(
      MIGRATION_ORDEM_ANEXOS,
      new Date().toISOString(),
    );
  }

  // 009: aditiva e idempotente (só ADD COLUMN / CREATE INDEX IF NOT EXISTS).
  aplicarMigration009ContratosProprios(db, MIGRATION_CONTRATOS_PROPRIOS);
  // 010: aditiva e idempotente (só ADD COLUMN inativado_em).
  aplicarMigration010ContratosInativadoEm(db);
  // 012: aditiva e idempotente (só CREATE TABLE pbi_cache). 011 reservada (locação).
  aplicarMigration012PbiCache(db);
  // 013: aditiva e idempotente (só ADD COLUMN suspenso_de / suspenso_ate).
  aplicarMigration013ContratosSuspensao(db);
  // 014: aditiva e idempotente (só CREATE TABLE parque_valor_historico).
  aplicarMigration014ParqueHistorico(db);
  // 015: cadastro do bot. Índice único só entre aprovados (ativo/inativo).
  aplicarMigration015BotUsuario(db);
  // 016: status de entrega e motivo de recusa. Não envia mensagem.
  aplicarMigration016BotEntrega(db);
  // 017: link do grupo, setores e campos declarados. Só aditiva; não altera linhas existentes.
  aplicarMigration017BotConvite(db);
  // 018: auditoria da API do bot. Sem corpo, telefone completo, e-mail ou setor.
  aplicarMigration018BotApiAuditoria(db);
  // 019: apelidos de setor (CC → Centro Cirúrgico). Não apaga apelido já gravado.
  aplicarMigration019BotSetorApelido(db);
  // 020: corte das sessões do painel. Só cria a tabela; o logout grava a linha.
  aplicarMigration020PainelSessaoRevogacao(db);
  // 021: apelido CME → CENTRAL DE MATERIAIS E ESTERILIZAÇÃO. Não recria se apagarem a linha.
  aplicarMigration021BotSetorApelidoCme(db);
  // 022: histórico da conversa do bot. Só cria tabela e índice; a limpeza é em runtime.
  aplicarMigration022BotConversa(db);
  // 023: trava e auditoria do relatório semanal.
  aplicarMigration023RelatorioVencidos(db);
  // 024: histórico próprio de OS (36 meses). Só cria tabelas; a carga é feita pelo relatório.
  aplicarMigration024OsHistorico(db);
  // 025: idempotência do webhook do WhatsApp (só wamid e horário).
  aplicarMigration025WhatsappWebhook(db);
}

/** Fecha o singleton — só para testes isolados. */
export function closeDbForTests() {
  exclusaoNaTransacao = false;
  if (globalThis.__aionSqlite) {
    globalThis.__aionSqlite.close();
    globalThis.__aionSqlite = undefined;
  }
}

/**
 * Apaga o rastro da exclusão no WAL. Dentro de uma transação só agenda:
 * o truncamento vale depois do commit (e, se o chamador não concluir, no
 * microtask seguinte — o convite grava auditoria dentro da transação).
 */
let exclusaoNaTransacao = false;
let checkpointAgendado = false;

function truncarWal(db: Database.Database) {
  for (let i = 0; i < 3; i++) {
    const linhas = db.pragma("wal_checkpoint(TRUNCATE)") as Array<{ busy?: number }>;
    if (!linhas.some((linha) => linha.busy)) return;
  }
}

function agendarCheckpoint(db: Database.Database) {
  if (checkpointAgendado) return;
  checkpointAgendado = true;
  queueMicrotask(() => {
    checkpointAgendado = false;
    exclusaoNaTransacao = false;
    if (!db.open || db.inTransaction) return;
    try {
      truncarWal(db);
    } catch {
      /* o checkpoint não muda a resposta do pedido */
    }
  });
}

/** Depois de apagar ou anonimizar. Fora de transação, trunca o WAL na hora. */
export function aposExclusao(db: Database.Database = getDb()) {
  if (db.inTransaction) {
    exclusaoNaTransacao = true;
    agendarCheckpoint(db);
    return;
  }
  exclusaoNaTransacao = false;
  truncarWal(db);
}

/** Depois do commit, se a transação apagou alguma coisa. */
export function concluirExclusao(db: Database.Database = getDb()) {
  if (!exclusaoNaTransacao || db.inTransaction) return;
  aposExclusao(db);
}

/** A transação desfez a exclusão: não trunca no próximo commit. */
export function descartarExclusaoPendente() {
  exclusaoNaTransacao = false;
}

export function getDb(): Database.Database {
  if (globalThis.__aionSqlite) return globalThis.__aionSqlite;

  const filePath = resolveDatabasePath();
  const db = new Database(filePath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("secure_delete = ON");
  migrate(db);

  globalThis.__aionSqlite = db;
  return db;
}

export function getDatabaseFilePath(): string {
  return resolveDatabasePath();
}
