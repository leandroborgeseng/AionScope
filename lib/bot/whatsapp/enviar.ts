/**
 * Envio de texto pela API oficial do WhatsApp (Cloud API).
 * Quem chama hoje é o relatório semanal. As rotas do bot não enviam mensagem.
 * URL e token ficam só no ambiente. Não há número de bot no código.
 */
export const WHATSAPP_URL_ENV = "AIONSCOPE_WHATSAPP_URL";
export const WHATSAPP_TOKEN_ENV = "AIONSCOPE_WHATSAPP_TOKEN";

const TIMEOUT_MS = 15_000;

export type ResultadoWhatsApp = { ok: true } | { ok: false; erro: string; status?: number };

let fetchImpl: typeof fetch = (...args) => fetch(...args);

export function __setFetchWhatsAppParaTestes(fn: typeof fetch | null) {
  fetchImpl = fn ?? ((...args) => fetch(...args));
}

export function whatsappConfigurado() {
  return Boolean((process.env[WHATSAPP_URL_ENV] ?? "").trim() && (process.env[WHATSAPP_TOKEN_ENV] ?? "").trim());
}

export function digitosDestino(telefone: string) {
  return telefone.replace(/\D/g, "");
}

/** POST comum à Cloud API. Não registra corpo, destino nem token. */
async function postarWhatsApp(url: string, token: string, corpo: Record<string, unknown>): Promise<ResultadoWhatsApp> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const resposta = await fetchImpl(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(corpo),
      signal: controller.signal,
    });
    if (!resposta.ok) return { ok: false, erro: `WhatsApp recusou (${resposta.status}).`, status: resposta.status };
    return { ok: true };
  } catch (err) {
    const abortou = err instanceof Error && err.name === "AbortError";
    return { ok: false, erro: abortou ? "Tempo esgotado ao enviar." : "Falha de rede ao enviar." };
  } finally {
    clearTimeout(timeout);
  }
}

function destinoValido(destino: string) {
  const para = digitosDestino(destino);
  return para.length >= 8 && para.length <= 15 ? para : null;
}

export async function enviarTextoWhatsApp(destino: string, texto: string): Promise<ResultadoWhatsApp> {
  const url = (process.env[WHATSAPP_URL_ENV] ?? "").trim();
  const token = (process.env[WHATSAPP_TOKEN_ENV] ?? "").trim();
  if (!url || !token) return { ok: false, erro: "WhatsApp não configurado." };
  const para = destinoValido(destino);
  if (!para) return { ok: false, erro: "Destino inválido." };
  return postarWhatsApp(url, token, {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: para,
    type: "text",
    text: { preview_url: false, body: texto },
  });
}

export const IDIOMA_MODELO_PADRAO = "pt_BR";

/** Corpo `type: template` da Cloud API, com os parâmetros de texto do corpo do modelo. */
export function corpoModeloWhatsApp(para: string, nomeModelo: string, idioma: string, parametros: string[]) {
  const componentes = parametros.length
    ? [
        {
          type: "body",
          parameters: parametros.map((texto) => ({ type: "text", text: texto })),
        },
      ]
    : [];
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: para,
    type: "template",
    template: {
      name: nomeModelo,
      language: { code: idioma || IDIOMA_MODELO_PADRAO },
      ...(componentes.length ? { components: componentes } : {}),
    },
  };
}

/**
 * Mensagem proativa por modelo aprovado na Meta. Funciona fora da janela de 24h.
 * Mesma URL e mesmo token do texto.
 */
export async function enviarModeloWhatsApp(
  destino: string,
  nomeModelo: string,
  idioma: string,
  parametros: string[],
): Promise<ResultadoWhatsApp> {
  const url = (process.env[WHATSAPP_URL_ENV] ?? "").trim();
  const token = (process.env[WHATSAPP_TOKEN_ENV] ?? "").trim();
  if (!url || !token) return { ok: false, erro: "WhatsApp não configurado." };
  const para = destinoValido(destino);
  if (!para) return { ok: false, erro: "Destino inválido." };
  const nome = nomeModelo.trim();
  if (!nome) return { ok: false, erro: "Modelo não configurado." };
  return postarWhatsApp(url, token, corpoModeloWhatsApp(para, nome, idioma.trim() || IDIOMA_MODELO_PADRAO, parametros));
}
