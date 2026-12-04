/** Relógio de Brasília para o dia da conversa e a janela diária do limite. */

export function diaSaoPaulo(instante: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instante);
}

function offsetMinutos(instante: Date): number {
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instante);
  const ler = (tipo: string) => Number(partes.find((parte) => parte.type === tipo)?.value ?? 0);
  const parede = Date.UTC(ler("year"), ler("month") - 1, ler("day"), ler("hour"), ler("minute"), ler("second"));
  return Math.round((parede - instante.getTime()) / 60_000);
}

/** 00:00 de Brasília do dia de `instante`, em instante UTC. */
export function inicioDiaSaoPaulo(instante: Date): Date {
  const [ano, mes, dia] = diaSaoPaulo(instante).split("-").map(Number);
  const meio = new Date(Date.UTC(ano!, (mes ?? 1) - 1, dia ?? 1, 15, 0, 0));
  const off = offsetMinutos(meio);
  return new Date(Date.UTC(ano!, (mes ?? 1) - 1, dia ?? 1, 0, 0, 0) - off * 60_000);
}
