/**
 * OS dos últimos 24 meses no Ciclo de vida.
 * A API de OS só entrega até 24 meses (periodo=DoisAnosCorrente). periodo=Todos
 * devolve HTTP 500 e não há período de 3 anos, então a janela é de 24 meses.
 * Corretiva = ehCorretivaOs (tudo que não é calibração, preventiva nem TSE).
 * As outras classes reusam classifyPlanoEc. A janela é móvel: da data atual
 * para trás, inclusive no instante exato de 24 meses.
 */
import { ehCorretivaOs } from "@/lib/bot/api/corretiva";
import { parsePbiDate } from "@/lib/pbi/dates";
import { classifyPlanoEc } from "@/lib/pbi/indicadores-os";
import { parseMoeda, semAcento } from "@/lib/ec/texto";

export const JANELA_OS_MESES = 24;
export const ROTULO_JANELA_OS = "24 meses";
/** Teto do relatório: 36 meses (3 anos), quando o histórico próprio cobre. */
export const JANELA_OS_MESES_MAX = 36;

/** "24 meses", "30 meses", "36 meses"; valor inválido cai em 24. */
export function rotuloJanelaOs(meses: number | null | undefined = JANELA_OS_MESES) {
  const n = Number.isFinite(meses) && (meses as number) >= 1 ? Math.floor(meses as number) : JANELA_OS_MESES;
  return `${n} ${n === 1 ? "mês" : "meses"}`;
}

export type ContagemOs3Anos = {
  total: number;
  corretivas: number;
  preventivas: number;
  calibracoes: number;
  segurancaEletrica: number;
};

export type OsParaContagem = {
  Tag?: string | null;
  Abertura?: string | null;
  TipoDeManutencao?: string | null;
  Tipo?: string | null;
};

export type ClasseOsCiclo = "corretiva" | "preventiva" | "calibracao" | "segurancaEletrica";

export function contagemVazia(): ContagemOs3Anos {
  return { total: 0, corretivas: 0, preventivas: 0, calibracoes: 0, segurancaEletrica: 0 };
}

/** Equipamento marcado com ValorDeSubstituicao > 0. Aquisição não marca. */
export function equipamentoSubstituivel(valorDeSubstituicao: string | null | undefined) {
  const valor = parseMoeda(valorDeSubstituicao);
  return valor != null && valor > 0;
}

/** Início inclusive da janela móvel de 24 meses (mesmo horário de parede). */
export function inicioJanelaOs(agora: Date, meses: number = JANELA_OS_MESES) {
  const limite = new Date(agora.getTime());
  limite.setMonth(limite.getMonth() - meses);
  return limite;
}

export function aberturaNaJanelaOs(abertura: Date, agora: Date, meses: number = JANELA_OS_MESES) {
  const limite = inicioJanelaOs(agora, meses);
  return abertura.getTime() >= limite.getTime() && abertura.getTime() <= agora.getTime();
}

/**
 * Corretiva segue ehCorretivaOs. Preventiva, calibração e segurança elétrica
 * seguem classifyPlanoEc (TSE = segurança elétrica).
 */
export function classeOsCiclo(os: OsParaContagem): ClasseOsCiclo {
  if (ehCorretivaOs(os)) return "corretiva";
  const plano = classifyPlanoEc(os.TipoDeManutencao) ?? classifyPlanoEc(os.Tipo);
  if (plano === "Preventiva") return "preventiva";
  if (plano === "Calibração") return "calibracao";
  if (plano === "TSE") return "segurancaEletrica";
  return "corretiva";
}

export function chaveTagCiclo(tag: string | null | undefined) {
  return semAcento(tag);
}

/** Conta OS geradas (pela Abertura) na janela. Canceladas entram: foram geradas. */
export function contarOsPorTag(lista: readonly OsParaContagem[], agora: Date, meses: number = JANELA_OS_MESES) {
  const mapa = new Map<string, ContagemOs3Anos>();
  for (const os of lista) {
    const tag = chaveTagCiclo(os.Tag);
    if (!tag) continue;
    const abertura = parsePbiDate(os.Abertura);
    if (!abertura || !aberturaNaJanelaOs(abertura, agora, meses)) continue;
    const atual = mapa.get(tag) ?? contagemVazia();
    atual.total += 1;
    const classe = classeOsCiclo(os);
    if (classe === "preventiva") atual.preventivas += 1;
    else if (classe === "calibracao") atual.calibracoes += 1;
    else if (classe === "segurancaEletrica") atual.segurancaEletrica += 1;
    else atual.corretivas += 1;
    mapa.set(tag, atual);
  }
  return mapa;
}

/** null quando o equipamento não é substituível ou o histórico não veio. */
export function contagemDoEquipamento(
  tag: string | null | undefined,
  substituivel: boolean,
  mapa: Map<string, ContagemOs3Anos> | null,
): ContagemOs3Anos | null {
  if (!substituivel || !mapa) return null;
  return mapa.get(chaveTagCiclo(tag)) ?? contagemVazia();
}
