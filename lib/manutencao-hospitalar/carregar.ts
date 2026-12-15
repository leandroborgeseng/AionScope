import { addMonths, format } from "date-fns";
import { fetchPbi } from "@/lib/pbi/client";
import { nowInSaoPaulo } from "@/lib/pbi/dates";
import { EMPTY_FILTERS, toUpstreamParams } from "@/lib/pbi/filters";
import type { CronogramaItem, OsAnaliticoItem, PbiResult } from "@/lib/pbi/types";
import { AVISO_FONTE_MH, type OsMhFonte } from "./agregar";

/**
 * Mesma consulta das telas da sala: os-analitico, periodo DoisAnosAtuais.
 * Os chips de 3, 6, 12 e 24 meses recortam essa lista pela data de abertura.
 * A janela móvel de 24 meses da API é DoisAnosCorrente; DoisAnosAtuais não a
 * cobre, então o chip de 24m só vê o que esta consulta trouxer.
 * Não grava histórico de OS nem altera outras cargas.
 */

function empresaIds() {
  const ids = (process.env.PBI_DEFAULT_EMPRESA_IDS ?? "2")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return ids.length ? ids : ["2"];
}

export type CargaManutencaoHospitalar = {
  itens: OsMhFonte[];
  /** null quando o cronograma não veio. Lista vazia é uma resposta válida. */
  cronograma: CronogramaItem[] | null;
  aviso: string | null;
  agora: Date;
  atualizadoEm: string | null;
  minutos: number | null;
};

function minutosDesde(iso: string | null, agoraMs: number) {
  if (!iso) return null;
  const instante = new Date(iso).getTime();
  if (!Number.isFinite(instante)) return null;
  return Math.max(0, Math.round((agoraMs - instante) / 60_000));
}

export type BuscarFonteMh = (
  resource: "os-analitico" | "cronograma",
  params: URLSearchParams,
) => Promise<PbiResult<OsAnaliticoItem[] | CronogramaItem[]>>;

export async function carregarManutencaoHospitalar(
  agora = nowInSaoPaulo(),
  buscar: BuscarFonteMh = fetchPbi,
): Promise<CargaManutencaoHospitalar> {
  const vazio = (aviso: string): CargaManutencaoHospitalar => ({
    itens: [],
    cronograma: null,
    aviso,
    agora,
    atualizadoEm: null,
    minutos: null,
  });
  try {
    const base = {
      ...EMPTY_FILTERS,
      from: format(addMonths(agora, -14), "yyyy-MM-dd"),
      to: format(agora, "yyyy-MM-dd"),
      tipoManutencao: "Todos" as const,
      somenteMedicos: false,
      empresaIds: empresaIds(),
    };
    const [resultado, cronograma] = await Promise.all([
      buscar("os-analitico", toUpstreamParams("os-analitico", base, { periodo: "DoisAnosAtuais", qtdPorPagina: "100000" })),
      buscar("cronograma", toUpstreamParams("cronograma", base)),
    ]);
    if (!resultado.ok) {
      console.error("[manutencao-hospitalar] fonte indisponível", resultado.status ?? "sem-status");
      return vazio(AVISO_FONTE_MH);
    }
    if (!Array.isArray(resultado.data)) {
      console.error("[manutencao-hospitalar] resposta sem lista de OS");
      return vazio(AVISO_FONTE_MH);
    }
    const planos = cronograma.ok && Array.isArray(cronograma.data) ? (cronograma.data as CronogramaItem[]) : null;
    if (!cronograma.ok) console.error("[manutencao-hospitalar] cronograma indisponível", cronograma.status ?? "sem-status");
    return {
      itens: resultado.data as OsAnaliticoItem[],
      cronograma: planos,
      aviso: null,
      agora,
      atualizadoEm: resultado.cachedAt,
      minutos: minutosDesde(resultado.cachedAt, Date.now()),
    };
  } catch (erro) {
    console.error("[manutencao-hospitalar] falha ao carregar", erro instanceof Error ? erro.name : "erro");
    return vazio(AVISO_FONTE_MH);
  }
}
