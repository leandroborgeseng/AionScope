/**
 * Liga e limites da conversa. Valor vazio, não numérico ou <= 0 cai no padrão.
 * A flag ausente ou diferente de true/1 deixa a triagem e o registro da resposta desligados.
 */

export const ENV_CONVERSA_ATIVA = "AIONSCOPE_BOT_CONVERSA_ATIVA";
export const ENV_PERGUNTAS_HORA = "AIONSCOPE_BOT_PERGUNTAS_HORA";
export const ENV_PERGUNTAS_DIA = "AIONSCOPE_BOT_PERGUNTAS_DIA";
export const ENV_RETENCAO_DIAS = "AIONSCOPE_BOT_CONVERSA_RETENCAO_DIAS";

export const PADRAO_PERGUNTAS_HORA = 10;
export const PADRAO_PERGUNTAS_DIA = 30;
export const PADRAO_RETENCAO_DIAS = 365;

function inteiroPositivo(bruto: string | undefined, padrao: number) {
  if (bruto == null) return padrao;
  const texto = bruto.trim();
  if (!texto || !/^\d+$/.test(texto)) return padrao;
  const valor = Number(texto);
  if (!Number.isSafeInteger(valor) || valor <= 0) return padrao;
  return valor;
}

export function conversaAtiva() {
  const valor = (process.env[ENV_CONVERSA_ATIVA] ?? "").trim().toLowerCase();
  return valor === "true" || valor === "1";
}

export function limitesPergunta() {
  return {
    hora: inteiroPositivo(process.env[ENV_PERGUNTAS_HORA], PADRAO_PERGUNTAS_HORA),
    dia: inteiroPositivo(process.env[ENV_PERGUNTAS_DIA], PADRAO_PERGUNTAS_DIA),
  };
}

export function diasRetencao() {
  return inteiroPositivo(process.env[ENV_RETENCAO_DIAS], PADRAO_RETENCAO_DIAS);
}
