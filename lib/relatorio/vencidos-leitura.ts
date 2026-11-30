/**
 * Monta o texto com a cópia do cronograma. Não envia, não grava e não marca slot.
 * O estado do slot é lido antes de montar o texto.
 */
import { chaveSlot } from "./vencidos-horario";
import { lerSlot } from "./vencidos-slot";
import { classificar, lerFonte } from "./vencidos-fonte";
import { montarPartes } from "./vencidos-texto";

export type EstadoPrevia = {
  slot: string | null;
  situacao: "fora_de_horario" | "ausente" | "reservado" | "enviado" | "erro";
  tentativas: number | null;
};

export function consultarEstadoSlot(instante = new Date()): EstadoPrevia {
  const slot = chaveSlot(instante);
  if (!slot) return { slot: null, situacao: "fora_de_horario", tentativas: null };
  const linha = lerSlot(slot);
  if (!linha) return { slot, situacao: "ausente", tentativas: 0 };
  return { slot, situacao: linha.status, tentativas: linha.tentativas };
}

export function montarPrevia(instante = new Date()) {
  const estado = consultarEstadoSlot(instante);
  const fonte = lerFonte(instante);
  if (!fonte.ok) return { ...fonte, estado };
  const relatorio = classificar(fonte.parque, fonte.planos, instante);
  return {
    ok: true as const,
    partes: montarPartes(relatorio, instante),
    total: relatorio.vencidos.length,
    fora: relatorio.fora.length,
    estado,
  };
}
