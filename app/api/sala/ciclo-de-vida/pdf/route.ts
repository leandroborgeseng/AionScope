import { NextResponse, type NextRequest } from "next/server";
import { sessaoPainelAtiva } from "@/lib/auth/painel-revogacao";
import { COOKIE_SESSAO_PAINEL, lerCookie, lerSessaoPainel, usuarioPainel } from "@/lib/auth/painel-sessao";
import { renderizarPdfCiclo } from "@/lib/ec/ciclo-pdf";
import { filtroCicloDe, linhaTitularPdf } from "@/lib/ec/ciclo-visao";
import { carregarSnapshot } from "@/lib/ec/montar-snapshot";
import { snapshotDemoAgora } from "@/lib/ec/snapshot-demo-agora";
import type { SalaSnapshot } from "@/lib/ec/snapshot-tipos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

let fonteSnapshot: () => Promise<SalaSnapshot> = carregarSnapshot;

/** Só testes: troca a carga do snapshot sem chamar a API. */
export function __setFonteCicloPdfParaTestes(fn: (() => Promise<SalaSnapshot>) | null) {
  fonteSnapshot = fn ?? carregarSnapshot;
}

export async function GET(request: NextRequest) {
  const sessao = await lerSessaoPainel(lerCookie(request, COOKIE_SESSAO_PAINEL));
  if (!sessao.ok || !sessaoPainelAtiva(sessao.jti)) {
    return NextResponse.json({ ok: false, message: "Não autenticado." }, { status: 401 });
  }

  const filtro = filtroCicloDe(request.nextUrl.searchParams.get("setor"), request.nextUrl.searchParams.get("ano"));
  const demo = request.nextUrl.searchParams.get("demo") === "1";
  try {
    const snapshot = demo ? snapshotDemoAgora() : await fonteSnapshot();
    const pdf = await renderizarPdfCiclo({
      snapshot,
      filtro,
      agora: new Date(),
      usuario: usuarioPainel(),
      titular: linhaTitularPdf(),
    });
    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="ciclo-de-vida.pdf"',
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    console.error("[ciclo-pdf] falha ao gerar");
    return NextResponse.json({ ok: false, message: "Não foi possível gerar o PDF." }, { status: 500 });
  }
}
