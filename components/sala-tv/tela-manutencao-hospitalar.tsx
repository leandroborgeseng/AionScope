"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { JetBrains_Mono } from "next/font/google";
import { useRouter } from "next/navigation";
import { QuadroIndicadoresMh } from "@/components/sala-tv/quadro-indicadores-mh";
import { QuadroManutencaoHospitalar } from "@/components/sala-tv/quadro-manutencao-hospitalar";
import { MH_OFICINAS_POR_PAGINA, MH_TECNICOS_POR_PAGINA, type PainelManutencaoHospitalar } from "@/lib/manutencao-hospitalar/agregar";
import type { PainelIndicadoresMh } from "@/lib/manutencao-hospitalar/indicadores";
import { relogioSala } from "@/lib/manutencao-hospitalar/relogio";
import type { TelaMh } from "@/lib/manutencao-hospitalar/rotas";
import "@/app/sala/sala.css";
import "@/app/sala/manutencao-hospitalar/manutencao.css";

const mono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500", "700"],
  variable: "--font-jetbrains",
});

/** Mesmo intervalo da sala (SALA_REFRESH_MS). */
const INTERVALO_ATUALIZACAO_MS = 2 * 60_000;
const INTERVALO_PAGINA_MS = 8_000;

export type TelaManutencaoHospitalarProps = {
  tela: TelaMh;
  oficinaQuery: string;
  demo: boolean;
  aviso: string | null;
  minutos: number | null;
  relogioInicial: string;
  painel: PainelManutencaoHospitalar | null;
  indicadores: PainelIndicadoresMh | null;
};

function PaginasPainel({
  painel,
  aviso,
  demo,
  oficinaQuery,
  relogio,
  minutos,
  estiloFrame,
}: {
  painel: PainelManutencaoHospitalar;
  aviso: string | null;
  demo: boolean;
  oficinaQuery: string;
  relogio: string;
  minutos: number | null;
  estiloFrame: CSSProperties;
}) {
  const [paginaTecnicos, setPaginaTecnicos] = useState(0);
  const [paginaOficinas, setPaginaOficinas] = useState(0);
  const tecnicos = painel.tecnicos.length;
  const oficinas = painel.oficinas.length;

  useEffect(() => {
    const paginasTec = Math.ceil(tecnicos / MH_TECNICOS_POR_PAGINA);
    const paginasOficinas = Math.ceil(oficinas / MH_OFICINAS_POR_PAGINA);
    if (paginasTec <= 1 && paginasOficinas <= 1) return;
    const id = window.setInterval(() => {
      if (paginasTec > 1) setPaginaTecnicos((pagina) => (pagina + 1) % paginasTec);
      if (paginasOficinas > 1) setPaginaOficinas((pagina) => (pagina + 1) % paginasOficinas);
    }, INTERVALO_PAGINA_MS);
    return () => window.clearInterval(id);
  }, [tecnicos, oficinas]);

  return (
    <QuadroManutencaoHospitalar
      painel={painel}
      aviso={aviso}
      demo={demo}
      oficinaQuery={oficinaQuery}
      relogio={relogio}
      minutos={minutos}
      paginaTecnicos={paginaTecnicos}
      paginaOficinas={paginaOficinas}
      estiloFrame={estiloFrame}
    />
  );
}

export function TelaManutencaoHospitalar({
  tela,
  oficinaQuery,
  demo,
  aviso,
  minutos,
  relogioInicial,
  painel,
  indicadores,
}: TelaManutencaoHospitalarProps) {
  const router = useRouter();
  const [escala, setEscala] = useState(1);
  const [deslocamento, setDeslocamento] = useState(0);
  const [relogio, setRelogio] = useState(relogioInicial);
  const estiloFrame = { transform: `translate(${deslocamento}px, ${deslocamento}px) scale(${escala})` };

  useEffect(() => {
    const id = window.setInterval(() => setRelogio(relogioSala()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const ajustar = () => setEscala(Math.min(window.innerWidth / 1920, window.innerHeight / 1080));
    ajustar();
    window.addEventListener("resize", ajustar);
    return () => window.removeEventListener("resize", ajustar);
  }, []);

  useEffect(() => {
    const atualizar = () => setDeslocamento(1 + (new Date().getHours() % 2));
    atualizar();
    const id = window.setInterval(atualizar, 60_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (demo) return;
    const id = window.setInterval(() => router.refresh(), INTERVALO_ATUALIZACAO_MS);
    return () => window.clearInterval(id);
  }, [demo, router]);

  return (
    <div className={`${mono.variable} sala-root`}>
      <div className="sala-viewport">
        <div className="sala-stage" style={{ width: Math.round(1920 * escala), height: Math.round(1080 * escala) }}>
          {tela === "indicadores" && indicadores ? (
            <QuadroIndicadoresMh
              painel={indicadores}
              aviso={aviso}
              demo={demo}
              oficinaQuery={oficinaQuery}
              relogio={relogio}
              minutos={minutos}
              estiloFrame={estiloFrame}
            />
          ) : painel ? (
            <PaginasPainel
              key={painel.oficinaSelecionada ?? ""}
              painel={painel}
              aviso={aviso}
              demo={demo}
              oficinaQuery={oficinaQuery}
              relogio={relogio}
              minutos={minutos}
              estiloFrame={estiloFrame}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
