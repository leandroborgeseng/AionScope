import { consultarEquipamento } from "@/lib/bot/api/equipamento";
import { atenderGet, metodosFechados } from "@/lib/bot/api/http";
import { agoraDaApi } from "@/lib/bot/api/relogio";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: Promise<{ tag: string }> };

export async function GET(request: Request, context: Ctx) {
  const { tag } = await context.params;
  return atenderGet(request, (usuarioId) => consultarEquipamento(tag, usuarioId, agoraDaApi()));
}

export const { POST, PUT, PATCH, DELETE } = metodosFechados();
