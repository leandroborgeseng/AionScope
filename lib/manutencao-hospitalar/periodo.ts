import { addMonths } from "date-fns";
import { parsePbiDate } from "@/lib/pbi/dates";

/** Meses corridos pela data de abertura. 12 é o padrão quando `?periodo=` falta ou é inválido. */
export const PERIODOS_MH = [3, 6, 12, 24] as const;
export type PeriodoMh = (typeof PERIODOS_MH)[number];
export const PERIODO_MH_PADRAO: PeriodoMh = 12;

export function lerPeriodoMh(valor: string | number | null | undefined): PeriodoMh {
  const n = typeof valor === "number" ? valor : Number(String(valor ?? "").trim());
  if (n === 3 || n === 6 || n === 12 || n === 24) return n;
  return PERIODO_MH_PADRAO;
}

/** Meia-noite do dia de hoje − N meses, nos campos de parede já em America/Sao_Paulo. */
export function inicioPeriodoMh(agora: Date, meses: PeriodoMh) {
  const marco = addMonths(agora, -meses);
  return new Date(marco.getFullYear(), marco.getMonth(), marco.getDate());
}

export function rotuloPeriodoMh(meses: PeriodoMh) {
  return `últimos ${meses} meses`;
}

/** A OS entra na métrica histórica quando a abertura cai na janela, inclusive no dia inicial. */
export function aberturaNoPeriodoMh(abertura: string | null | undefined, agora: Date, meses: PeriodoMh) {
  const data = parsePbiDate(abertura);
  if (!data) return false;
  return data >= inicioPeriodoMh(agora, meses);
}
