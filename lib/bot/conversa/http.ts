/**
 * Porta das rotas POST /api/bot/v1/conversa/*.
 * O Bearer é o mesmo da v1. Sem ele, 401. Método fora do POST, 405.
 * O limite técnico de 600/min continua. O corpo não entra em log nem em auditoria.
 */
import { registrarConsultaApi } from "@/lib/bot/auditoria";
import { hashConsulta, json } from "@/lib/bot/api/http";
import { chaveLimite, consumirLimiteApi } from "@/lib/bot/api/limite";
import { anotarRecusaAuth } from "@/lib/bot/api/recusa";
import { bearerConfere, botIdAtual, tokenConfigurado } from "@/lib/bot/api/token";
import { MSG_BOT_DESATIVADO } from "@/lib/bot/mensagens";
import { identificarRemetente } from "@/lib/bot/usuarios";
import { conversaAtiva } from "./config";

function apresentado(request: Request) {
  return (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
}

/** null quando o Bearer da v1 confere. Não grava a pergunta. */
export function autenticarConversa(request: Request): Response | null {
  if (!tokenConfigurado()) {
    anotarRecusaAuth(503);
    return json(503, { ok: false, message: "API desativada." });
  }
  if (!bearerConfere(request)) {
    anotarRecusaAuth(401);
    return json(401, { ok: false });
  }
  return null;
}

/** Cota técnica por token. Memória só: não grava a pergunta. */
export function limitarToken(request: Request): Response | null {
  const limite = consumirLimiteApi([chaveLimite("token", apresentado(request))]);
  if (!limite.permitido) return json(429, { ok: false }, { "retry-after": String(limite.retryAfter) });
  return null;
}

/** Cota técnica da pessoa, só quando o telefone está ativo. */
export function limitarPessoa(telefone: unknown): Response | null {
  if (typeof telefone !== "string") return null;
  const identificado = identificarRemetente(telefone);
  if (!identificado.ok) return null;
  const limite = consumirLimiteApi([chaveLimite("pessoa", identificado.usuarioId)]);
  if (!limite.permitido) return json(429, { ok: false }, { "retry-after": String(limite.retryAfter) });
  return null;
}

export function exigirConversaAtiva(): Response | null {
  if (conversaAtiva()) return null;
  return json(503, { ok: false, decisao: "desativado", message: MSG_BOT_DESATIVADO });
}

export function fecharConversa(request: Request) {
  if (!tokenConfigurado()) {
    anotarRecusaAuth(503);
    return json(503, { ok: false, message: "API desativada." });
  }
  if (!bearerConfere(request)) {
    anotarRecusaAuth(401);
    return json(401, { ok: false });
  }
  return json(405, { ok: false }, { allow: "POST" });
}

/** Trilha da API, só com rota e status. O corpo da pergunta não entra. */
export function auditarConversa(request: Request, status: number, telefone: unknown, inicio: number) {
  try {
    const url = new URL(request.url);
    const identificado = typeof telefone === "string" ? identificarRemetente(telefone) : null;
    registrarConsultaApi({
      usuarioId: identificado?.usuarioId ?? null,
      botId: botIdAtual(),
      rota: url.pathname.slice(0, 180),
      queryHash: hashConsulta(url),
      telefoneMascarado: null,
      status,
      latenciaMs: Math.max(0, Math.min(120_000, Math.round(performance.now() - inicio))),
    });
  } catch {
    /* a trilha não substitui a resposta e não leva o corpo */
  }
}
