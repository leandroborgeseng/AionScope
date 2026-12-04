import { exigirSessaoAdmin } from "@/lib/auth/contratos-sessao";
import { montarPrevia } from "@/lib/relatorio/vencidos-leitura";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function metodoFechado() {
  return new Response(null, { status: 405, headers: { allow: "GET" } });
}

export async function GET(request: Request) {
  const recusa = await exigirSessaoAdmin(request);
  if (recusa) return recusa;
  const previa = montarPrevia();
  if (!previa.ok) return Response.json({ ok: false, message: previa.motivo, estado: previa.estado }, { status: 503 });
  return Response.json({
    ok: true,
    partes: previa.partes,
    total: previa.total,
    fora: previa.fora,
    estado: previa.estado,
  });
}

export function POST() {
  return metodoFechado();
}

export function PUT() {
  return metodoFechado();
}

export function PATCH() {
  return metodoFechado();
}

export function DELETE() {
  return metodoFechado();
}
