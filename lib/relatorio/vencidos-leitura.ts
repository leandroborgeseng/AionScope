/**
 * Monta o texto com a cópia do cronograma. Não envia, não grava e não marca slot.
 */
import { classificar, lerFonte } from "./vencidos-fonte";
import { montarPartes } from "./vencidos-texto";

export function montarPrevia(instante = new Date()) {
  const fonte = lerFonte(instante);
  if (!fonte.ok) return fonte;
  const relatorio = classificar(fonte.parque, fonte.planos, instante);
  return {
    ok: true as const,
    partes: montarPartes(relatorio, instante),
    total: relatorio.vencidos.length,
    fora: relatorio.fora.length,
  };
}
