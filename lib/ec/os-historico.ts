/**
 * Histórico próprio de OS para o Ciclo de vida.
 * A API só devolve 24 meses (DoisAnosCorrente), sem filtro de data. Cada carga bem-sucedida
 * é gravada aqui (upsert por OS) e o relatório soma API + histórico para chegar a 36 meses.
 * A cobertura real cresce 1 mês por mês desde a primeira carga: cobertura = 24 + meses desde ela
 * (teto 36). Nunca apaga linhas.
 */
import type Database from "better-sqlite3";
import { JANELA_OS_MESES, JANELA_OS_MESES_MAX, type OsParaContagem } from "@/lib/ec/ciclo-os";
import { parsePbiDate } from "@/lib/pbi/dates";
import { texto } from "@/lib/ec/texto";

export type OsHistoricoEntrada = OsParaContagem & { OS?: string | number | null; CodigoSerialOS?: string | number | null };

function chaveOs(os: OsHistoricoEntrada) {
  const chave = texto(os.OS == null ? "" : String(os.OS)) || texto(os.CodigoSerialOS == null ? "" : String(os.CodigoSerialOS));
  return chave || null;
}

/** Grava (upsert) as OS com Tag e Abertura válidas. Devolve quantas foram gravadas. */
export function salvarOsHistorico(db: Database.Database, lista: readonly OsHistoricoEntrada[], agora: Date = new Date()) {
  const iso = agora.toISOString();
  const upsert = db.prepare(
    `INSERT INTO os_historico (os_key, tag, abertura, abertura_ms, tipo_manutencao, tipo, primeira_vez_em, atualizado_em)
     VALUES (@os_key, @tag, @abertura, @abertura_ms, @tipo_manutencao, @tipo, @agora, @agora)
     ON CONFLICT(os_key) DO UPDATE SET
       tag = excluded.tag,
       abertura = excluded.abertura,
       abertura_ms = excluded.abertura_ms,
       tipo_manutencao = excluded.tipo_manutencao,
       tipo = excluded.tipo,
       atualizado_em = excluded.atualizado_em`,
  );
  let gravadas = 0;
  const tx = db.transaction(() => {
    for (const os of lista) {
      const os_key = chaveOs(os);
      const tag = texto(os.Tag);
      const abertura = parsePbiDate(os.Abertura);
      if (!os_key || !tag || !abertura) continue;
      upsert.run({
        os_key,
        tag,
        abertura: texto(os.Abertura),
        abertura_ms: abertura.getTime(),
        tipo_manutencao: texto(os.TipoDeManutencao),
        tipo: texto(os.Tipo),
        agora: iso,
      });
      gravadas += 1;
    }
    // Só marca cobertura quando a carga trouxe dados: lista vazia não prova janela de 24 meses.
    if (lista.length > 0) {
      db.prepare(
        `INSERT INTO os_historico_meta (id, primeira_carga_em, ultima_carga_em) VALUES (1, @agora, @agora)
         ON CONFLICT(id) DO UPDATE SET ultima_carga_em = excluded.ultima_carga_em`,
      ).run({ agora: iso });
    }
  });
  tx();
  return gravadas;
}

export function lerOsHistorico(db: Database.Database, desdeMs?: number): Array<OsParaContagem & { OS: string }> {
  const linhas = db
    .prepare(
      `SELECT os_key, tag, abertura, tipo_manutencao, tipo FROM os_historico
       WHERE abertura_ms >= ? ORDER BY abertura_ms`,
    )
    .all(desdeMs ?? 0) as Array<{ os_key: string; tag: string; abertura: string; tipo_manutencao: string; tipo: string }>;
  return linhas.map((l) => ({
    OS: l.os_key,
    Tag: l.tag,
    Abertura: l.abertura,
    TipoDeManutencao: l.tipo_manutencao,
    Tipo: l.tipo,
  }));
}

function mesesEntre(de: Date, ate: Date) {
  let meses = (ate.getFullYear() - de.getFullYear()) * 12 + (ate.getMonth() - de.getMonth());
  if (ate.getDate() < de.getDate()) meses -= 1;
  return Math.max(0, meses);
}

/** Meses efetivamente cobertos: 24 (API) + meses desde a primeira carga guardada, no teto de 36. */
export function coberturaOsMeses(db: Database.Database, agora: Date) {
  const meta = db.prepare("SELECT primeira_carga_em FROM os_historico_meta WHERE id = 1").get() as
    | { primeira_carga_em: string }
    | undefined;
  if (!meta) return JANELA_OS_MESES;
  const primeira = new Date(meta.primeira_carga_em);
  if (Number.isNaN(primeira.getTime())) return JANELA_OS_MESES;
  return Math.min(JANELA_OS_MESES_MAX, JANELA_OS_MESES + mesesEntre(primeira, agora));
}

/** API (dado mais novo) + histórico; deduplica por OS. Sem OS na API, entram só as guardadas. */
export function mesclarOs<T extends OsHistoricoEntrada>(api: readonly T[], historico: readonly OsHistoricoEntrada[]) {
  const vistas = new Set<string>();
  const saida: OsHistoricoEntrada[] = [];
  for (const os of api) {
    const k = chaveOs(os);
    if (k) vistas.add(k);
    saida.push(os);
  }
  for (const os of historico) {
    const k = chaveOs(os);
    if (k && vistas.has(k)) continue;
    saida.push(os);
  }
  return saida;
}
