/**
 * Feriados automáticos do SLA de 1º atendimento: nacionais, do estado de SP e de Franca/SP.
 * Móveis saem da Páscoa (algoritmo gregoriano anônimo): Carnaval (seg e ter), Sexta-feira Santa
 * e Corpus Christi. EC_FERIADOS (manual) é somado a estes em horario-util.
 *
 * Fontes: Lei federal 662/1949 e 14.759/2023 (20/11 nacional); Lei estadual SP 9.497/1997
 * (9 de julho); Franca: Lei municipal 1.547/1967 com a redação da Lei 6.730/2006 (Sexta-feira
 * Santa, Corpus Christi, 20/11, 28/11 fundação do município e 08/12 N. S. da Conceição).
 * Carnaval e Corpus Christi são ponto facultativo na esfera federal, mas param o atendimento;
 * Corpus Christi também é feriado municipal em Franca.
 */

export function pascoa(ano: number) {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(ano, mes - 1, dia);
}

function iso(ano: number, mes: number, dia: number) {
  const d = new Date(ano, mes, dia);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function apos(base: Date, dias: number) {
  return iso(base.getFullYear(), base.getMonth(), base.getDate() + dias);
}

const FIXOS_NACIONAIS: Array<[number, number]> = [
  [1, 1], // Confraternização Universal
  [4, 21], // Tiradentes
  [5, 1], // Dia do Trabalho
  [9, 7], // Independência
  [10, 12], // N. S. Aparecida
  [11, 2], // Finados
  [11, 15], // Proclamação da República
  [11, 20], // Consciência Negra (nacional desde 2024; municipal em Franca desde 2006)
  [12, 25], // Natal
];

/** Datas ISO (yyyy-mm-dd) dos feriados automáticos do ano. */
export function feriadosAutomaticos(ano: number): Set<string> {
  const p = pascoa(ano);
  const datas = new Set<string>();
  for (const [mes, dia] of FIXOS_NACIONAIS) datas.add(iso(ano, mes - 1, dia));
  datas.add(apos(p, -48)); // Carnaval, segunda
  datas.add(apos(p, -47)); // Carnaval, terça
  datas.add(apos(p, -2)); // Sexta-feira Santa
  datas.add(apos(p, 60)); // Corpus Christi
  datas.add(iso(ano, 6, 9)); // SP: Revolução Constitucionalista
  datas.add(iso(ano, 10, 28)); // Franca: fundação do município
  datas.add(iso(ano, 11, 8)); // Franca: N. S. da Conceição
  return datas;
}

const cache = new Map<number, Set<string>>();

export function ehFeriadoAutomatico(ano: number, diaIso: string) {
  let set = cache.get(ano);
  if (!set) {
    set = feriadosAutomaticos(ano);
    cache.set(ano, set);
  }
  return set.has(diaIso);
}
