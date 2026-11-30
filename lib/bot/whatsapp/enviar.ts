/**
 * Envio de texto pela API oficial do WhatsApp (Cloud API).
 * Quem chama hoje é o relatório semanal. As rotas do bot não enviam mensagem.
 * URL e token ficam só no ambiente. Não há número de bot no código.
 */
export const WHATSAPP_URL_ENV = "AIONSCOPE_WHATSAPP_URL";
export const WHATSAPP_TOKEN_ENV = "AIONSCOPE_WHATSAPP_TOKEN";

const TIMEOUT_MS = 15_000;

export type ResultadoWhatsApp = { ok: true } | { ok: false; erro: string };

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

export async function enviarTextoWhatsApp(destino: string, texto: string): Promise<ResultadoWhatsApp> {
  const url = (process.env[WHATSAPP_URL_ENV] ?? "").trim();
  const token = (process.env[WHATSAPP_TOKEN_ENV] ?? "").trim();
  if (!url || !token) return { ok: false, erro: "WhatsApp não configurado." };
  const para = digitosDestino(destino);
  if (para.length < 8 || para.length > 15) return { ok: false, erro: "Destino inválido." };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const resposta = await fetchImpl(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: para,
        type: "text",
        text: { preview_url: false, body: texto },
      }),
      signal: controller.signal,
    });
    if (!resposta.ok) return { ok: false, erro: `WhatsApp recusou (${resposta.status}).` };
    return { ok: true };
  } catch (err) {
    const abortou = err instanceof Error && err.name === "AbortError";
    return { ok: false, erro: abortou ? "Tempo esgotado ao enviar." : "Falha de rede ao enviar." };
  } finally {
    clearTimeout(timeout);
  }
}
