import { createReadStream, statSync } from "fs";
import { Readable } from "stream";
import { NextResponse } from "next/server";
import { exigirSessaoAdmin } from "@/lib/auth/contratos-sessao";
import { recusarEvidencia, tokenEvidenciaValido } from "@/lib/treinamentos/evidencias";
import {
  caminhoProtocoloBbraunInfusomat,
  NOME_PDF_PROTOCOLO_BBRAUN_INFUSOMAT,
  protocoloBbraunInfusomatExiste,
} from "@/lib/treinamentos/protocolo-bbraun";

export const runtime = "nodejs";

/**
 * Protocolo TSC do Infusomat compactplus. Mesma trava das listas de presença:
 * sessão de administrador sempre e, se houver, TREINAMENTOS_EVIDENCIAS_TOKEN.
 * O corpo vai em stream para não carregar o PDF inteiro na memória.
 */
export async function GET(request: Request) {
  const negado = await exigirSessaoAdmin(request);
  if (negado) return negado;
  if (!tokenEvidenciaValido(request)) {
    return recusarEvidencia();
  }

  if (!protocoloBbraunInfusomatExiste()) {
    return NextResponse.json({ erro: "protocolo não encontrado" }, { status: 404 });
  }

  const caminho = caminhoProtocoloBbraunInfusomat();
  const stat = statSync(caminho);
  const stream = createReadStream(caminho);
  const web = Readable.toWeb(stream) as ReadableStream;

  return new NextResponse(web, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(stat.size),
      "Content-Disposition": `inline; filename="${NOME_PDF_PROTOCOLO_BBRAUN_INFUSOMAT}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
