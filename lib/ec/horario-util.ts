import { addDays } from "date-fns";
import { ehFeriadoAutomatico } from "@/lib/ec/feriados";

export const HORA_INICIO_PADRAO = 7;
export const HORA_FIM_PADRAO = 17;

export type HorarioUtilConfig = {
  inicio: number;
  fim: number;
  /** Feriados manuais (EC_FERIADOS). */
  feriados: Set<string>;
  /** Soma os feriados nacionais, de SP e de Franca (calculados). Ausente = desligado. */
  automaticos?: boolean;
};

/** Hora do relógio ("7", "7.5", "07:30"); vazio, texto ou fora de 0–24 vira null. */
export function parseHora(valor: string | undefined | null): number | null {
  const bruto = (valor ?? "").trim();
  if (!bruto) return null;
  const hm = /^(\d{1,2}):(\d{2})$/.exec(bruto);
  const n = hm ? Number(hm[1]) + Number(hm[2]) / 60 : /^\d+([.,]\d+)?$/.test(bruto) ? Number(bruto.replace(",", ".")) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > 24) return null;
  return n;
}

export function horarioUtilConfig(env: Record<string, string | undefined> = process.env): HorarioUtilConfig {
  let inicio = parseHora(env.EC_HORA_INICIO) ?? HORA_INICIO_PADRAO;
  let fim = parseHora(env.EC_HORA_FIM) ?? HORA_FIM_PADRAO;
  // Expediente vazio ou invertido nunca vale: volta ao padrão 7–17h.
  if (fim <= inicio) {
    inicio = HORA_INICIO_PADRAO;
    fim = HORA_FIM_PADRAO;
  }
  const feriados = new Set(
    (env.EC_FERIADOS ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter((item) => /^\d{4}-\d{2}-\d{2}$/.test(item)),
  );
  const desligado = /^(0|false|nao|não|off)$/i.test((env.EC_FERIADOS_AUTOMATICOS ?? "").trim());
  return { inicio, fim, feriados, automaticos: !desligado };
}

function isoDay(day: Date) {
  const m = String(day.getMonth() + 1).padStart(2, "0");
  const d = String(day.getDate()).padStart(2, "0");
  return `${day.getFullYear()}-${m}-${d}`;
}

function startOfDay(day: Date) {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate());
}

export function isDiaUtil(day: Date, config: HorarioUtilConfig) {
  const dow = day.getDay();
  if (dow === 0 || dow === 6) return false;
  const dia = isoDay(day);
  if (config.feriados.has(dia)) return false;
  return !(config.automaticos && ehFeriadoAutomatico(day.getFullYear(), dia));
}

export function dentroDoExpediente(moment: Date, config: HorarioUtilConfig) {
  if (!isDiaUtil(moment, config)) return false;
  const hora = moment.getHours() + moment.getMinutes() / 60 + moment.getSeconds() / 3600;
  return hora >= config.inicio && hora < config.fim;
}

function windowOn(day: Date, config: HorarioUtilConfig) {
  if (!isDiaUtil(day, config)) return null;
  return {
    start: new Date(day.getFullYear(), day.getMonth(), day.getDate(), config.inicio, 0, 0, 0),
    end: new Date(day.getFullYear(), day.getMonth(), day.getDate(), config.fim, 0, 0, 0),
  };
}

/** Milissegundos úteis entre duas datas no relógio de parede de America/Sao_Paulo. */
export function diffHorasUteisMs(from: Date, to: Date, config: HorarioUtilConfig) {
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to.getTime() <= from.getTime()) return 0;
  let total = 0;
  const last = startOfDay(to);
  for (let day = startOfDay(from); day.getTime() <= last.getTime(); day = addDays(day, 1)) {
    const window = windowOn(day, config);
    if (!window) continue;
    const overlapStart = Math.max(from.getTime(), window.start.getTime());
    const overlapEnd = Math.min(to.getTime(), window.end.getTime());
    if (overlapEnd > overlapStart) total += overlapEnd - overlapStart;
  }
  return total;
}

export function diffHorasUteis(from: Date, to: Date, config: HorarioUtilConfig) {
  return diffHorasUteisMs(from, to, config) / 3_600_000;
}
