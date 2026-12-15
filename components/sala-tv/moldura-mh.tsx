import type { CSSProperties, ReactNode } from "react";
import type { PeriodoMh } from "@/lib/manutencao-hospitalar/periodo";
import { hrefManutencaoHospitalar, type TelaMh } from "@/lib/manutencao-hospitalar/rotas";

function textoAtualizacao(demo: boolean, minutos: number | null) {
  if (demo) return "demonstração";
  if (minutos == null) return "Effort";
  if (minutos < 1) return "Effort · agora";
  return `Effort · há ${minutos} min`;
}

export function MolduraMh({
  tela,
  demo,
  oficina,
  periodo,
  relogio,
  minutos,
  aviso,
  estiloFrame,
  mioloClass,
  rodape,
  children,
  overlay,
}: {
  tela: TelaMh;
  demo: boolean;
  oficina: string;
  periodo: PeriodoMh;
  relogio: string;
  minutos: number | null;
  aviso: string | null;
  estiloFrame?: CSSProperties;
  mioloClass: string;
  rodape: ReactNode;
  children: ReactNode;
  overlay?: ReactNode;
}) {
  const titulo = tela === "indicadores" ? "Indicadores" : "OS prediais";
  return (
    <div className="sala-frame" style={estiloFrame}>
      <div className="sala-faixa" />
      <header className="sala-cabecalho">
        {/* Mesmo arquivo do cabeçalho da sala; a altura vem do CSS da TV. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/aion-logo.png" alt="Aion Engenharia" />
        <div className="sala-divisor" />
        <div className="sala-cabecalho-marca">
          <div className="sala-rotulo">MANUTENÇÃO HOSPITALAR</div>
          <div className="sala-titulo">{titulo}</div>
        </div>
        <nav className="sala-pills" aria-label="Telas da manutenção hospitalar">
          <a
            className={tela === "painel" ? "sala-pill ativa" : "sala-pill"}
            href={hrefManutencaoHospitalar("painel", oficina || null, demo, periodo)}
            aria-current={tela === "painel" ? "page" : undefined}
          >
            Painel principal
          </a>
          <a
            className={tela === "indicadores" ? "sala-pill ativa" : "sala-pill"}
            href={hrefManutencaoHospitalar("indicadores", oficina || null, demo, periodo)}
            aria-current={tela === "indicadores" ? "page" : undefined}
          >
            Indicadores
          </a>
        </nav>
        <div className="sala-relogio">{relogio}</div>
      </header>
      <div className={aviso ? "sala-miolo sala-mh-miolo aviso" : mioloClass}>
        {aviso ? (
          <div className="sala-cartao sala-mh-aviso" role="status">
            <div className="sala-rotulo-bloco">FONTE INDISPONÍVEL</div>
            <p>{aviso}</p>
          </div>
        ) : (
          children
        )}
      </div>
      <footer className="sala-rodape">
        <div className="sala-rodape-metricas">
          {rodape}
          <span>{textoAtualizacao(demo, minutos)}</span>
        </div>
      </footer>
      {overlay}
    </div>
  );
}
