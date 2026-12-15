"use client";

import { useEffect, useState, type ReactNode } from "react";
import { JetBrains_Mono } from "next/font/google";
import { useRouter } from "next/navigation";
import { ModalDetalheMh, ModalListaMh } from "@/components/sala-tv/drill-mh";
import { QuadroIndicadoresMh } from "@/components/sala-tv/quadro-indicadores-mh";
import { QuadroManutencaoHospitalar } from "@/components/sala-tv/quadro-manutencao-hospitalar";
import { MH_OFICINAS_POR_PAGINA, MH_TECNICOS_POR_PAGINA, type OficinaChipMh, type PainelManutencaoHospitalar } from "@/lib/manutencao-hospitalar/agregar";
import { filtrarDrillMh, type LinhaDrillMh } from "@/lib/manutencao-hospitalar/drill";
import type { PainelIndicadoresMh } from "@/lib/manutencao-hospitalar/indicadores";
import type { PeriodoMh } from "@/lib/manutencao-hospitalar/periodo";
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
  periodo: PeriodoMh;
  demo: boolean;
  aviso: string | null;
  minutos: number | null;
  relogioInicial: string;
  painel: PainelManutencaoHospitalar | null;
  indicadores: PainelIndicadoresMh | null;
  oficinas: OficinaChipMh[];
  linhasDrill: LinhaDrillMh[];
};

function usePaginacao(oficinas: number, tecnicos = 0) {
  const [paginaTecnicos, setPaginaTecnicos] = useState(0);
  const [paginaOficinas, setPaginaOficinas] = useState(0);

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

  return { paginaTecnicos, paginaOficinas };
}

function QuadroDoPainel({
  painel,
  comum,
  onOs,
}: {
  painel: PainelManutencaoHospitalar;
  comum: {
    aviso: string | null;
    demo: boolean;
    oficinaQuery: string;
    periodo: PeriodoMh;
    relogio: string;
    minutos: number | null;
    estiloFrame: { transform: string };
    onDrill: (chave: string, titulo: string) => void;
    overlay: ReactNode;
  };
  onOs: (os: string) => void;
}) {
  const paginacao = usePaginacao(painel.oficinas.length, painel.tecnicos.length);
  return (
    <QuadroManutencaoHospitalar
      painel={painel}
      paginaTecnicos={paginacao.paginaTecnicos}
      paginaOficinas={paginacao.paginaOficinas}
      onOs={onOs}
      {...comum}
    />
  );
}

function QuadroDosIndicadores({
  indicadores,
  oficinas,
  comum,
}: {
  indicadores: PainelIndicadoresMh;
  oficinas: OficinaChipMh[];
  comum: {
    aviso: string | null;
    demo: boolean;
    oficinaQuery: string;
    periodo: PeriodoMh;
    relogio: string;
    minutos: number | null;
    estiloFrame: { transform: string };
    onDrill: (chave: string, titulo: string) => void;
    overlay: ReactNode;
  };
}) {
  const paginacao = usePaginacao(oficinas.length);
  return (
    <QuadroIndicadoresMh painel={indicadores} oficinas={oficinas} paginaOficinas={paginacao.paginaOficinas} {...comum} />
  );
}

export function TelaManutencaoHospitalar({
  tela,
  oficinaQuery,
  periodo,
  demo,
  aviso,
  minutos,
  relogioInicial,
  painel,
  indicadores,
  oficinas,
  linhasDrill,
}: TelaManutencaoHospitalarProps) {
  const router = useRouter();
  const [escala, setEscala] = useState(1);
  const [deslocamento, setDeslocamento] = useState(0);
  const [relogio, setRelogio] = useState(relogioInicial);
  const [lista, setLista] = useState<{ chave: string; titulo: string } | null>(null);
  const [osAberta, setOsAberta] = useState<string | null>(null);
  const [veioDaLista, setVeioDaLista] = useState(false);
  const marcaConsulta = `${oficinaQuery}|${periodo}`;
  const [consulta, setConsulta] = useState(marcaConsulta);
  if (consulta !== marcaConsulta) {
    setConsulta(marcaConsulta);
    setLista(null);
    setOsAberta(null);
  }
  const estiloFrame = { transform: `translate(${deslocamento}px, ${deslocamento}px) scale(${escala})` };
  const linha = osAberta ? linhasDrill.find((item) => item.os === osAberta) ?? null : null;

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

  useEffect(() => {
    if (!lista && !osAberta) return;
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key !== "Escape") return;
      if (osAberta) setOsAberta(null);
      else setLista(null);
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [lista, osAberta]);

  const onDrill = (chave: string, titulo: string) => {
    setOsAberta(null);
    setLista({ chave, titulo });
  };
  const onOs = (os: string) => {
    setVeioDaLista(false);
    setOsAberta(os);
  };
  const overlay: ReactNode = (
    <>
      {lista ? (
        <ModalListaMh
          titulo={lista.titulo}
          linhas={filtrarDrillMh(linhasDrill, lista.chave)}
          onFechar={() => setLista(null)}
          onOs={(os) => {
            setVeioDaLista(true);
            setOsAberta(os);
          }}
        />
      ) : null}
      {linha ? <ModalDetalheMh linha={linha} onFechar={() => setOsAberta(null)} onVoltar={veioDaLista ? () => setOsAberta(null) : undefined} /> : null}
    </>
  );
  const comum = { aviso, demo, oficinaQuery, periodo, relogio, minutos, estiloFrame, onDrill, overlay };

  return (
    <div className={`${mono.variable} sala-root`}>
      <div className="sala-viewport">
        <div className="sala-stage" style={{ width: Math.round(1920 * escala), height: Math.round(1080 * escala) }}>
          {tela === "indicadores" && indicadores ? (
            <QuadroDosIndicadores key={indicadores.oficinaSelecionada ?? ""} indicadores={indicadores} oficinas={oficinas} comum={comum} />
          ) : painel ? (
            <QuadroDoPainel key={painel.oficinaSelecionada ?? ""} painel={painel} comum={comum} onOs={onOs} />
          ) : null}
        </div>
      </div>
    </div>
  );
}
