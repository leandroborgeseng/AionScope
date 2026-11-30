/**
 * Terça-feira, hora 9, no relógio de Brasília.
 * O tick do agendador é de 1 minuto: a janela é 09:00–09:59.
 * A chave do slot é a data civil desse dia, uma por semana.
 */
const FUSO = "America/Sao_Paulo";

/** Só a string exata `true`. `TRUE`, `1`, ` true` e `yes` ficam desligados. */
export function relatorioAtivo() {
  return process.env.RELATORIO_VENCIDOS_ATIVO === "true";
}

export function chaveSlot(instante: Date): string | null {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: FUSO,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instante);
  const ler = (tipo: string) => partes.find((parte) => parte.type === tipo)?.value ?? "";
  if (ler("weekday") !== "Tue") return null;
  if (Number(ler("hour")) !== 9) return null;
  return `${ler("year")}-${ler("month")}-${ler("day")}`;
}
