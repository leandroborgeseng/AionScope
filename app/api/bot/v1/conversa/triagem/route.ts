import { json } from "@/lib/bot/api/http";
import { MSG_JSON } from "@/lib/bot/mensagens";
import { auditarConversa, autenticarConversa, exigirConversaAtiva, fecharConversa, limitarPessoa, limitarToken } from "@/lib/bot/conversa/http";
import { triar } from "@/lib/bot/conversa/triagem";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function telefoneDe(body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const telefone = (body as { telefone?: unknown }).telefone;
  return typeof telefone === "string" ? telefone : null;
}

export async function POST(request: Request) {
  const inicio = performance.now();
  const auth = autenticarConversa(request);
  if (auth) return auth;
  const off = exigirConversaAtiva();
  if (off) return off;
  const cota = limitarToken(request);
  if (cota) return cota;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(400, { ok: false, message: MSG_JSON });
  }
  const pessoa = limitarPessoa(telefoneDe(body));
  if (pessoa) return pessoa;
  try {
    const resultado = triar(body, new Date());
    auditarConversa(request, resultado.status, telefoneDe(body), inicio);
    return json(resultado.status, resultado.corpo);
  } catch {
    return json(500, { ok: false });
  }
}

const fechar = (request: Request) => fecharConversa(request);

export { fechar as GET, fechar as PUT, fechar as PATCH, fechar as DELETE };
