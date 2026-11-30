import { sessaoContratosValida } from "@/lib/auth/contratos-sessao";
import { listarConversas, registrarLeituraConversa } from "@/lib/bot/conversa/historico";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MSG_401 = "Entre com a senha de administrador.";
const MSG_403 = "Você não tem acesso a esta tela.";

/** Sem cookie: 401. Cookie que não é sessão de admin: 403. */
export async function exigirAdminLeitura(request: Request) {
  if (await sessaoContratosValida(request)) return null;
  const cookie = request.headers.get("cookie")?.trim();
  if (!cookie) return Response.json({ ok: false, message: MSG_401 }, { status: 401 });
  return Response.json({ ok: false, message: MSG_403 }, { status: 403 });
}

export async function GET(request: Request) {
  const recusa = await exigirAdminLeitura(request);
  if (recusa) return recusa;
  try {
    const resultado = listarConversas(new URL(request.url).searchParams, new Date());
    if (!resultado.ok) return Response.json({ ok: false, message: resultado.message }, { status: resultado.status });
    registrarLeituraConversa();
    return Response.json({ ok: true, ...resultado.data });
  } catch {
    return Response.json({ ok: false, message: "Não foi possível carregar." }, { status: 500 });
  }
}
