import type { CSSProperties, ReactNode } from "react";
import { ChipsOficinasMh } from "@/components/sala-tv/chips-oficinas-mh";
import { MolduraMh } from "@/components/sala-tv/moldura-mh";
import {
  MH_TECNICOS_POR_PAGINA,
  ORDEM_PRIORIDADE_MH,
  rotuloFaixaPrioridade,
  type FaixaPrioridadeMh,
  type LinhaOsMh,
  type PainelManutencaoHospitalar,
} from "@/lib/manutencao-hospitalar/agregar";
import { chaveFaixa, chaveTecnico } from "@/lib/manutencao-hospitalar/drill";
import type { PeriodoMh } from "@/lib/manutencao-hospitalar/periodo";

const COR_PRIORIDADE: Record<FaixaPrioridadeMh, string> = {
  alta: "#D9620F",
  media: "#E8B10E",
  normal: "#2C66AB",
  baixa: "#97C752",
  indefinida: "#B7C4D6",
};

export type QuadroManutencaoHospitalarProps = {
  painel: PainelManutencaoHospitalar;
  aviso: string | null;
  demo: boolean;
  oficinaQuery: string;
  periodo: PeriodoMh;
  relogio: string;
  minutos: number | null;
  paginaTecnicos: number;
  paginaOficinas: number;
  estiloFrame?: CSSProperties;
};

function paginas(total: number, tamanho: number) {
  return Math.max(1, Math.ceil(total / tamanho));
}

function fatia<T>(itens: T[], pagina: number, tamanho: number) {
  if (itens.length <= tamanho) return itens;
  const n = paginas(itens.length, tamanho);
  const indice = ((pagina % n) + n) % n;
  return itens.slice(indice * tamanho, indice * tamanho + tamanho);
}

function mediaDias(valor: number | null) {
  if (valor == null) return "—";
  return `${valor.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}d`;
}

function topo(visiveis: number, total: number) {
  if (total > visiveis) return `${visiveis} de ${total}`;
  return String(total);
}

function LinhaLarga({ linha, onOs }: { linha: LinhaOsMh; onOs: (os: string) => void }) {
  return (
    <div className={linha.atrasada ? "sala-mh-linha sala-mh-larga atrasada" : "sala-mh-linha sala-mh-larga"}>
      <button type="button" className="sala-mh-os-num sala-mh-clicavel" onClick={() => onOs(linha.os)}>
        {linha.os}
      </button>
      <span className="sala-mh-nome" title={linha.setor}>{linha.setor}</span>
      <span className="sala-mh-nome" title={linha.oficina}>{linha.oficina}</span>
      <span className="sala-mh-nome" title={linha.tecnico}>{linha.tecnico}</span>
      <span className="sala-mh-nome" title={linha.prioridade}>{linha.prioridade}</span>
      <span className="sala-mh-nome">{linha.abertura}</span>
      <span className="sala-mh-nome">{linha.situacao}</span>
      <span className="sala-mh-idade">{linha.idadeDias}d</span>
    </div>
  );
}

function LinhaMeia({ linha, onOs }: { linha: LinhaOsMh; onOs: (os: string) => void }) {
  return (
    <div className={linha.atrasada ? "sala-mh-linha sala-mh-meia atrasada" : "sala-mh-linha sala-mh-meia"}>
      <button type="button" className="sala-mh-os-num sala-mh-clicavel" onClick={() => onOs(linha.os)}>
        {linha.os}
      </button>
      <span className="sala-mh-nome" title={linha.setor}>{linha.setor}</span>
      <span className="sala-mh-nome" title={`${linha.oficina} · ${linha.prioridade}`}>{linha.oficina}</span>
      <span className="sala-mh-idade">{linha.idadeDias}d</span>
    </div>
  );
}

export function QuadroManutencaoHospitalar({
  painel,
  aviso,
  demo,
  oficinaQuery,
  periodo,
  relogio,
  minutos,
  paginaTecnicos,
  paginaOficinas,
  estiloFrame,
  onDrill,
  onOs,
  overlay,
}: QuadroManutencaoHospitalarProps & {
  onDrill: (chave: string, titulo: string) => void;
  onOs: (os: string) => void;
  overlay?: ReactNode;
}) {
  const tecnicos = fatia(painel.tecnicos, paginaTecnicos, MH_TECNICOS_POR_PAGINA);
  const paginasTec = paginas(painel.tecnicos.length, MH_TECNICOS_POR_PAGINA);
  const indiceTec = paginasTec <= 1 ? 0 : ((paginaTecnicos % paginasTec) + paginasTec) % paginasTec;
  const maxFaixa = Math.max(1, ...painel.faixas.map((faixa) => faixa.total));
  const vazioLista = painel.oficinaAusente
    ? "Essa oficina não está nas OS abertas."
    : painel.oficinaSelecionada
      ? "Nenhuma OS aberta nesta oficina."
      : "Nenhuma OS aberta de manutenção hospitalar.";

  return (
    <MolduraMh
      tela="painel"
      demo={demo}
      oficina={oficinaQuery}
      periodo={periodo}
      relogio={relogio}
      minutos={minutos}
      aviso={aviso}
      estiloFrame={estiloFrame}
      mioloClass="sala-miolo sala-mh-miolo"
      overlay={overlay}
      rodape={
        <>
          <span>Atraso · Alta <b>2d</b></span>
          <span>Média <b>7d</b></span>
          <span>Normal <b>15d</b></span>
          <span>Baixa <b>30d</b></span>
          {painel.semData > 0 ? <span>{painel.semData} sem data de abertura</span> : null}
        </>
      }
    >
      <div className="sala-mh-kpis">
        <button type="button" className="sala-cartao sala-mh-kpi sala-mh-clicavel" onClick={() => onDrill("abertas", "OS abertas")}>
          <div className="sala-rotulo-bloco">OS ABERTAS</div>
          <div className="sala-numero">{painel.kpis.abertas}</div>
          <div className="sala-mh-sub">prediais · pela situação</div>
        </button>
        <button type="button" className="sala-cartao sala-mh-kpi atraso sala-mh-clicavel" onClick={() => onDrill("atrasadas", "Atrasadas")}>
          <div className="sala-rotulo-bloco">ATRASADAS</div>
          <div className="sala-numero">{painel.kpis.atrasadas}</div>
          <div className="sala-mh-sub">acima do prazo da prioridade</div>
        </button>
        <button type="button" className="sala-cartao sala-mh-kpi atraso sala-mh-clicavel" onClick={() => onDrill("alta-todas", "Alta prioridade atrasada")}>
          <div className="sala-rotulo-bloco">ALTA ATRASADA</div>
          <div className="sala-numero">{painel.kpis.altaAtrasadas}</div>
          <div className="sala-mh-sub">prazo de 2 dias</div>
        </button>
        <button type="button" className="sala-cartao sala-mh-kpi sala-mh-clicavel" onClick={() => onDrill("com-data", "Idade média")}>
          <div className="sala-rotulo-bloco">IDADE MÉDIA</div>
          <div className="sala-numero">{mediaDias(painel.kpis.idadeMediaDias)}</div>
          <div className="sala-mh-sub">desde a abertura</div>
        </button>
        <button type="button" className="sala-cartao sala-mh-kpi sala-mh-clicavel" onClick={() => onDrill("mais-antiga", "OS mais antiga")}>
          <div className="sala-rotulo-bloco">MAIS ANTIGA</div>
          <div className="sala-numero">{painel.kpis.maisAntiga ? `${painel.kpis.maisAntiga.idadeDias}d` : "—"}</div>
          <div className="sala-mh-sub" title={painel.kpis.maisAntiga?.setor}>
            {painel.kpis.maisAntiga ? `OS ${painel.kpis.maisAntiga.os} · ${painel.kpis.maisAntiga.oficina}` : "sem abertura"}
          </div>
        </button>
      </div>

      <ChipsOficinasMh
        tela="painel"
        demo={demo}
        oficinas={painel.oficinas}
        selecionada={painel.oficinaSelecionada}
        ausente={painel.oficinaAusente}
        pagina={paginaOficinas}
        periodo={periodo}
      />

      <section className="sala-cartao sala-mh-cartao" aria-label="Alta prioridade atrasada">
        <div className="sala-mh-cabeca">
          <div className="sala-rotulo-bloco">ALTA PRIORIDADE · ATRASADAS</div>
          <button type="button" className="sala-mh-total sala-mh-clicavel" onClick={() => onDrill("alta-todas", "Alta prioridade atrasada")}>
            {topo(painel.altaAtrasadas.length, painel.altaAtrasadasTotal)}
          </button>
        </div>
        <p className="sala-mh-dica">OS · setor · oficina · técnico · prioridade · abertura · situação · idade</p>
        {painel.altaAtrasadas.length === 0 ? <p className="sala-mh-vazio">Nenhuma alta prioridade atrasada.</p> : null}
        <div className="sala-mh-lista">
          {painel.altaAtrasadas.map((linha) => (
            <LinhaLarga key={linha.os} linha={linha} onOs={onOs} />
          ))}
        </div>
      </section>

      <div className="sala-mh-par">
        <section className="sala-cartao sala-mh-cartao" aria-label="Prioridade normal">
          <div className="sala-mh-cabeca">
            <div className="sala-rotulo-bloco">PRIORIDADE NORMAL</div>
            <button type="button" className="sala-mh-total sala-mh-clicavel" onClick={() => onDrill("normais", "Prioridade normal")}>
              {topo(painel.normais.length, painel.normaisTotal)}
            </button>
          </div>
          <p className="sala-mh-dica">mais antigas primeiro · OS · setor · oficina · idade</p>
          {painel.normais.length === 0 ? <p className="sala-mh-vazio">Nenhuma OS de prioridade normal.</p> : null}
          <div className="sala-mh-lista">
            {painel.normais.map((linha) => (
              <LinhaMeia key={linha.os} linha={linha} onOs={onOs} />
            ))}
          </div>
        </section>
        <section className="sala-cartao sala-mh-cartao" aria-label="Dez mais antigas">
          <div className="sala-mh-cabeca">
            <div className="sala-rotulo-bloco">10 MAIS ANTIGAS</div>
            <button type="button" className="sala-mh-total sala-mh-clicavel" onClick={() => onDrill("mais-antigas", "10 mais antigas")}>
              {painel.maisAntigas.length}
            </button>
          </div>
          <p className="sala-mh-dica">qualquer prioridade · OS · setor · oficina · idade</p>
          {painel.maisAntigas.length === 0 ? <p className="sala-mh-vazio">{vazioLista}</p> : null}
          <div className="sala-mh-lista">
            {painel.maisAntigas.map((linha) => (
              <LinhaMeia key={`antiga-${linha.os}`} linha={linha} onOs={onOs} />
            ))}
          </div>
        </section>
      </div>

      <div className="sala-mh-par">
        <section className="sala-cartao sala-mh-cartao" aria-label="Carga por técnico">
          <div className="sala-mh-cabeca">
            <div className="sala-rotulo-bloco">CARGA POR TÉCNICO</div>
            {paginasTec > 1 ? <span className="sala-mh-total">{indiceTec + 1}/{paginasTec}</span> : null}
          </div>
          <p className="sala-mh-dica">abertas · atrasadas · OS mais antiga</p>
          {tecnicos.length === 0 ? <p className="sala-mh-vazio">{vazioLista}</p> : null}
          <div className="sala-mh-lista">
            {tecnicos.map((tecnico) => (
              <button
                key={tecnico.tecnico}
                type="button"
                className="sala-mh-linha sala-mh-tec sala-mh-clicavel"
                onClick={() => onDrill(chaveTecnico(tecnico.tecnico), `Técnico · ${tecnico.tecnico}`)}
              >
                <span className="sala-mh-nome" title={tecnico.tecnico}>{tecnico.tecnico}</span>
                <span className="sala-mh-conta">{tecnico.abertas}</span>
                <span className={tecnico.atrasadas > 0 ? "sala-mh-conta atraso" : "sala-mh-conta"}>{tecnico.atrasadas}</span>
                <span className="sala-mh-idade">{tecnico.maisAntigaDias == null ? "—" : `${tecnico.maisAntigaDias}d`}</span>
              </button>
            ))}
          </div>
        </section>
        <section className="sala-cartao sala-mh-faixas" aria-label="Envelhecimento">
          <div className="sala-mh-cabeca">
            <div className="sala-rotulo-bloco">ENVELHECIMENTO</div>
            <div className="sala-mh-legenda">
              {ORDEM_PRIORIDADE_MH.filter((faixa) => faixa !== "indefinida").map((faixa) => (
                <span key={faixa}>
                  <i style={{ background: COR_PRIORIDADE[faixa] }} />
                  {rotuloFaixaPrioridade(faixa)}
                </span>
              ))}
            </div>
          </div>
          {painel.faixas.map((faixa) => (
            <div key={faixa.id} className="sala-mh-faixa">
              <button type="button" className="sala-mh-faixa-nome sala-mh-clicavel" onClick={() => onDrill(chaveFaixa(faixa.id), faixa.label)}>
                {faixa.label}
              </button>
              <div className="sala-mh-trilho">
                {faixa.partes.filter((parte) => parte.total > 0).map((parte) => (
                  <button
                    key={parte.faixa}
                    type="button"
                    className="sala-mh-trecho sala-mh-clicavel"
                    style={{ width: `${(parte.total / maxFaixa) * 100}%`, background: COR_PRIORIDADE[parte.faixa] }}
                    aria-label={`${faixa.label} · ${rotuloFaixaPrioridade(parte.faixa)} · ${parte.total}`}
                    onClick={() => onDrill(chaveFaixa(faixa.id, parte.faixa), `${faixa.label} · ${rotuloFaixaPrioridade(parte.faixa)}`)}
                  />
                ))}
              </div>
              <button type="button" className="sala-mh-faixa-num sala-mh-clicavel" onClick={() => onDrill(chaveFaixa(faixa.id), faixa.label)}>
                {faixa.total}
              </button>
            </div>
          ))}
        </section>
      </div>
    </MolduraMh>
  );
}
