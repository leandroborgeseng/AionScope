import { consultarHistorico } from "@/lib/bot/api/historico";
import { atenderGet, metodosFechados } from "@/lib/bot/api/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export function GET(request: Request) {
  return atenderGet(request, (usuarioId) => consultarHistorico(request, usuarioId));
}

export const { POST, PUT, PATCH, DELETE } = metodosFechados();
