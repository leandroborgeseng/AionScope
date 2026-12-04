/**
 * Webhook da WhatsApp Cloud API. Público no middleware (rota exata /api/whatsapp/webhook),
 * protegido pela assinatura X-Hub-Signature-256. Só liga com
 * AIONSCOPE_WHATSAPP_WEBHOOK_ATIVO=true.
 */
import { after } from "next/server";
import {
  LIMITE_CORPO_BYTES,
  assinaturaConfere,
  processarEventoWebhook,
  verificarAssinaturaWebhook,
  webhookAtivo,
} from "@/lib/bot/whatsapp/webhook";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function texto(status: number, corpo = "") {
  return new Response(corpo, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const resultado = verificarAssinaturaWebhook(url.searchParams);
  return texto(resultado.status, resultado.corpo);
}

export async function POST(request: Request) {
  if (!webhookAtivo()) return texto(404);
  const corpoCru = await request.text();
  if (Buffer.byteLength(corpoCru, "utf8") > LIMITE_CORPO_BYTES) return texto(413);
  if (!assinaturaConfere(corpoCru, request.headers.get("x-hub-signature-256"))) return texto(401);
  let payload: unknown;
  try {
    payload = JSON.parse(corpoCru);
  } catch {
    return texto(200);
  }
  const agora = new Date();
  const tarefa = () =>
    processarEventoWebhook(payload, agora).catch(() => {
      console.error("[whatsapp-webhook] falha ao processar evento");
    });
  try {
    after(tarefa);
  } catch {
    await tarefa();
  }
  return texto(200);
}
