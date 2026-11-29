/**
 * Catálogo compartilhado de nomes de setor das rotas do bot:
 * /os, /os/por-setor, /cronograma e /calibracao (e o histórico).
 * Junta OS no recorte, parque e cronograma no recorte.
 */
import type { CronogramaItem, EquipamentoItem, OsAnaliticoItem } from "@/lib/pbi/types";
import { lerLista } from "./copia";
import { cronogramaNoEscopoBot, oficinaNoEscopoBot } from "./escopo";

export type CopiaOk = { ok: true; itens: unknown[]; fetchedAt: string; idadeSegundos: number };

export function nomesSetorNaCopia(
  os: CopiaOk | null,
  parque: CopiaOk | null,
  cronograma: CopiaOk | null,
): Array<string | null | undefined> {
  const nomes: Array<string | null | undefined> = [];
  if (os) {
    for (const item of os.itens as OsAnaliticoItem[]) {
      if (oficinaNoEscopoBot(item.Oficina)) nomes.push(item.Setor);
    }
  }
  if (parque) for (const item of parque.itens as EquipamentoItem[]) nomes.push(item.Setor);
  if (cronograma) {
    for (const item of cronograma.itens as CronogramaItem[]) {
      if (cronogramaNoEscopoBot(item)) nomes.push(item.Setor);
    }
  }
  return nomes;
}

/** Lê as cópias disponíveis. Não falha se uma delas faltar. */
export function carregarNomesSetorBot(agora?: number) {
  const os = lerLista("os-analitico", agora);
  const parque = lerLista("equipamentos", agora);
  const cronograma = lerLista("cronograma", agora);
  const osOk = os.ok ? os : null;
  const parqueOk = parque.ok ? parque : null;
  const cronogramaOk = cronograma.ok ? cronograma : null;
  return {
    os: osOk,
    parque: parqueOk,
    cronograma: cronogramaOk,
    nomes: nomesSetorNaCopia(osOk, parqueOk, cronogramaOk),
  };
}
