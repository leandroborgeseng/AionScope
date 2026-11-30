import { json } from "@/lib/bot/api/http";
import { MSG_JSON } from "@/lib/bot/mensagens";
import { auditarConversa, autenticarConversa, exigirConversaAtiva, fecharConversa, limitarToken } from "@/lib/bot/conversa/http";
import { registrarResposta } from "@/lib/bot/conversa/resposta";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: Promise<{ registroId: string }> };

export async function POST(request: Request, context: Ctx) {
  const inicio = performance.now();
  const auth = autenticarConversa(request);
  if (auth) return auth;
  const off = exigirConversaAtiva();
  if (off) return off;
  const cota = limitarToken(request);
  if (cota) return cota;
  const { registroId } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(400, { ok: false, message: MSG_JSON });
  }
  try {
    const resultado = registrarResposta(registroId, body, new Date());
    auditarConversa(request, resultado.status, null, inicio);
    return json(resultado.status, resultado.corpo);
  } catch {
    return json(500, { ok: false });
  }
}

const fechar = (request: Request) => fecharConversa(request);

export { fechar as GET, fechar as PUT, fechar as PATCH, fechar as DELETE };
