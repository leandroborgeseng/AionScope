/**
 * Trava do slot semanal. `enviado` não se repete.
 * `erro` e reserva órfã (processo caiu com status `reservado`) tentam de novo
 * dentro da janela, até o teto. A reserva recente de outra instância não é roubada.
 */
import { getDb } from "@/lib/db/client";

export const TETO_TENTATIVAS = 3;
/** Reserva sem atualização por este tempo é órfã e pode ser refeita. */
export const RESERVA_ORFA_MS = 2 * 60 * 1000;

export type StatusSlot = "reservado" | "enviado" | "erro";

export type LinhaSlot = {
  slot: string;
  criado_em: string;
  atualizado_em: string | null;
  partes: number;
  status: StatusSlot;
  erro: string | null;
  telefone_mascarado: string;
  tentativas: number;
};

export function lerSlot(slot: string): LinhaSlot | null {
  const linha = getDb()
    .prepare(
      `SELECT slot, criado_em, atualizado_em, partes, status, erro, telefone_mascarado, tentativas
       FROM relatorio_vencidos_envio WHERE slot = ?`,
    )
    .get(slot) as LinhaSlot | undefined;
  return linha ?? null;
}

export function reservaOrfa(linha: Pick<LinhaSlot, "status" | "atualizado_em" | "criado_em">, agora: Date) {
  if (linha.status !== "reservado") return false;
  const marca = Date.parse(linha.atualizado_em || linha.criado_em);
  if (!Number.isFinite(marca)) return true;
  return agora.getTime() - marca >= RESERVA_ORFA_MS;
}

/** Nova tentativa só para erro ou reserva antiga, abaixo do teto. Nunca para `enviado`. */
export function podeRepetir(linha: LinhaSlot, agora: Date) {
  if (linha.status === "enviado") return false;
  if (linha.tentativas >= TETO_TENTATIVAS) return false;
  if (linha.status === "erro") return true;
  if (linha.status === "reservado") return reservaOrfa(linha, agora);
  return false;
}

function conflito(err: unknown) {
  const codigo = (err as { code?: string } | null)?.code;
  return codigo === "SQLITE_CONSTRAINT_PRIMARYKEY" || codigo === "SQLITE_CONSTRAINT";
}

/**
 * Ganha o slot ou a nova tentativa. `false` quando outra instância já reservou,
 * o envio já concluiu, ou o teto de tentativas acabou.
 */
export function reclamarSlot(slot: string, mascara: string, agora: Date) {
  const db = getDb();
  const iso = agora.toISOString();
  const corte = new Date(agora.getTime() - RESERVA_ORFA_MS).toISOString();
  const inserir = db.transaction(() => {
    db.prepare(
      `INSERT INTO relatorio_vencidos_envio
         (slot, criado_em, atualizado_em, partes, status, erro, telefone_mascarado, tentativas)
       VALUES (?, ?, ?, 0, 'reservado', NULL, ?, 1)`,
    ).run(slot, iso, iso, mascara);
  });
  try {
    inserir.immediate();
    return true;
  } catch (err) {
    if (!conflito(err)) throw err;
  }
  const atualizado = db
    .prepare(
      `UPDATE relatorio_vencidos_envio
       SET status = 'reservado',
           tentativas = tentativas + 1,
           atualizado_em = ?,
           erro = NULL,
           telefone_mascarado = ?,
           partes = 0
       WHERE slot = ?
         AND tentativas < ?
         AND (
           status = 'erro'
           OR (status = 'reservado' AND (atualizado_em IS NULL OR atualizado_em <= ?))
         )`,
    )
    .run(iso, mascara, slot, TETO_TENTATIVAS, corte);
  return atualizado.changes === 1;
}

export function tocarSlot(slot: string, agora: Date, partes?: number) {
  if (partes === undefined) {
    getDb()
      .prepare("UPDATE relatorio_vencidos_envio SET atualizado_em = ? WHERE slot = ?")
      .run(agora.toISOString(), slot);
    return;
  }
  getDb()
    .prepare("UPDATE relatorio_vencidos_envio SET atualizado_em = ?, partes = ? WHERE slot = ? AND status = 'reservado'")
    .run(agora.toISOString(), partes, slot);
}

export function concluirEnvio(slot: string, partes: number, status: "enviado" | "erro", erro: string | null, agora: Date) {
  getDb()
    .prepare(
      `UPDATE relatorio_vencidos_envio
       SET partes = ?, status = ?, erro = ?, atualizado_em = ?
       WHERE slot = ?`,
    )
    .run(partes, status, erro, agora.toISOString(), slot);
}
