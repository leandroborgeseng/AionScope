/**
 * Cliente da API da xAI (Grok), compatível com OpenAI: POST {base}/chat/completions com tools.
 * Base fixa https://api.x.ai/v1. A chave fica só no ambiente (XAI_API_KEY) e só sai no Bearer.
 * Não manda usuário, telefone, e-mail nem IP. Timeout padrão 30 s para as duas chamadas juntas.
 */

export const XAI_BASE_URL = "https://api.x.ai/v1";
export const ENV_XAI_API_KEY = "XAI_API_KEY";
export const ENV_IA_MODELO = "AIONSCOPE_BOT_IA_MODELO";
export const ENV_IA_ATIVA = "AIONSCOPE_BOT_IA_ATIVA";
/** Modelo leve da conta xAI (aparece em GET /v1/models). Trocável por AIONSCOPE_BOT_IA_MODELO. */
export const MODELO_PADRAO = "grok-4.20-0309-non-reasoning";
export const TIMEOUT_PADRAO_MS = 30_000;
/** Teto da 2ª chamada (redação da resposta). */
export const MAX_TOKENS_REDACAO = 600;

export class IaIndisponivel extends Error {
  constructor(readonly motivo: "nao_configurado" | "timeout" | "conexao" | "http" | "resposta") {
    super(motivo);
  }
}

export type MensagemChat = {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: ChamadaFerramenta[];
  tool_call_id?: string;
};

export type ChamadaFerramenta = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

export type FerramentaChat = {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
};

export type RespostaChat = {
  mensagem: MensagemChat;
  tokensEntrada: number;
  tokensSaida: number;
  modelo: string;
};

let fetchImpl: typeof fetch = (...args) => fetch(...args);

export function __setFetchIaParaTestes(fn: typeof fetch | null) {
  fetchImpl = fn ?? ((...args) => fetch(...args));
}

export function iaAtiva() {
  return process.env[ENV_IA_ATIVA] === "true";
}

export function modeloIa() {
  const valor = (process.env[ENV_IA_MODELO] ?? "").trim();
  if (!valor || valor.length > 80 || !/^[A-Za-z0-9._:-]+$/.test(valor)) return MODELO_PADRAO;
  return valor;
}

export function iaConfigurada() {
  return Boolean((process.env[ENV_XAI_API_KEY] ?? "").trim());
}

function inteiro(valor: unknown) {
  return typeof valor === "number" && Number.isFinite(valor) && valor >= 0 ? Math.min(10_000_000, Math.round(valor)) : 0;
}

export async function completarChat(
  mensagens: MensagemChat[],
  tools: FerramentaChat[] | null,
  prazoMs: number,
  maxTokens?: number,
): Promise<RespostaChat> {
  const chave = (process.env[ENV_XAI_API_KEY] ?? "").trim();
  if (!chave) throw new IaIndisponivel("nao_configurado");
  if (prazoMs <= 0) throw new IaIndisponivel("timeout");
  const modelo = modeloIa();
  const corpo: Record<string, unknown> = { model: modelo, messages: mensagens };
  if (tools && tools.length) {
    corpo.tools = tools;
    corpo.tool_choice = "auto";
  }
  if (maxTokens && maxTokens > 0) corpo.max_tokens = maxTokens;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), prazoMs);
  let dados: unknown;
  try {
    const resposta = await fetchImpl(`${XAI_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${chave}`, "content-type": "application/json" },
      body: JSON.stringify(corpo),
      signal: controller.signal,
    });
    if (!resposta.ok) {
      console.warn(`[bot-ia] xai indisponível: http ${resposta.status}`);
      throw new IaIndisponivel("http");
    }
    dados = await resposta.json();
  } catch (err) {
    if (err instanceof IaIndisponivel) throw err;
    const abortou = err instanceof Error && err.name === "AbortError";
    console.warn(`[bot-ia] xai indisponível: ${abortou ? "timeout" : "conexao"}`);
    throw new IaIndisponivel(abortou ? "timeout" : "conexao");
  } finally {
    clearTimeout(timer);
  }
  const obj = dados && typeof dados === "object" ? (dados as Record<string, unknown>) : null;
  const escolhas = obj && Array.isArray(obj.choices) ? obj.choices : [];
  const primeira = escolhas[0] && typeof escolhas[0] === "object" ? (escolhas[0] as Record<string, unknown>) : null;
  const mensagem = primeira && primeira.message && typeof primeira.message === "object" ? primeira.message : null;
  if (!mensagem) throw new IaIndisponivel("resposta");
  const uso = obj && obj.usage && typeof obj.usage === "object" ? (obj.usage as Record<string, unknown>) : {};
  return {
    mensagem: mensagem as MensagemChat,
    tokensEntrada: inteiro(uso.prompt_tokens),
    tokensSaida: inteiro(uso.completion_tokens),
    modelo: typeof obj?.model === "string" && obj.model ? obj.model.slice(0, 80) : modelo,
  };
}
