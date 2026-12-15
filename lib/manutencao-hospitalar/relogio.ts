/** Relógio da TV no horário de Brasília, a partir do instante real. */
export function relogioSala(instante = new Date()) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(instante);
}
