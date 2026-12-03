/**
 * Sinais de Engenharia Clínica para a triagem, sem LLM.
 * Lista versionada no repositório. Não lê variável de ambiente.
 * Revisão prevista junto do histórico com bloqueio=guardrail.
 */
export const TERMOS_EC = [
  "ordem de servico",
  "equipamento",
  "equipamentos",
  "manutencao",
  "manutencoes",
  "preventiva",
  "preventivas",
  "calibra",
  "calibracao",
  "seguranca eletrica",
  "tse",
  "cronograma",
] as const;
