import type { CSSProperties } from "react";
import { MolduraMh } from "@/components/sala-tv/moldura-mh";
import {
  MH_OFICINAS_POR_PAGINA,
  MH_TECNICOS_POR_PAGINA,
  ORDEM_PRIORIDADE_MH,
  rotuloFaixaPrioridade,
  type FaixaPrioridadeMh,
  type LinhaOsMh,
  type OficinaChipMh,
  type PainelManutencaoHospitalar,
} from "@/lib/manutencao-hospitalar/agregar";
import { hrefManutencaoHospitalar } from "@/lib/manutencao-hospitalar/rotas";
import { normalizeOficina } from "@/lib/pbi/oficina-ec";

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

function oficinasVisiveis(painel: PainelManutencaoHospitalar, pagina: number) {
  const visiveis = fatia(painel.oficinas, pagina, MH_OFICINAS_POR_PAGINA);
  if (painel.oficinaAusente || !painel.oficinaSelecionada) return visiveis;
  if (visiveis.some((oficina) => oficina.nome === painel.oficinaSelecionada)) return visiveis;
  const selecionada = painel.oficinas.find((oficina) => oficina.nome === painel.oficinaSelecionada);
  if (!selecionada) return visiveis;
  return [...visiveis.slice(0, -1), selecionada];
}

function mediaDias(valor: number | null) {
  if (valor == null) return "—";
  return `${valor.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}d`;
}

function topo(visiveis: number, total: number) {
  if (total > visiveis) return `${visiveis} de ${total}`;
  return String(total);
}

function LinhaLarga({ linha }: { linha: LinhaOsMh }) {
  return (
    <div className={linha.atrasada ? "sala-mh-linha sala-mh-larga atrasada" : "sala-mh-linha sala-mh-larga"}>
      <span className="sala-mh-os-num">{linha.os}</span>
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

function LinhaMeia({ linha }: { linha: LinhaOsMh }) {
  return (
    <div className={linha.atrasada ? "sala-mh-linha sala-mh-meia atrasada" : "sala-mh-linha sala-mh-meia"}>
      <span className="sala-mh-os-num">{linha.os}</span>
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
  relogio,
  minutos,
  paginaTecnicos,
  paginaOficinas,
  estiloFrame,
}: QuadroManutencaoHospitalarProps) {
  const tecnicos = fatia(painel.tecnicos, paginaTecnicos, MH_TECNICOS_POR_PAGINA);
  const paginasTec = paginas(painel.tecnicos.length, MH_TECNICOS_POR_PAGINA);
  const chips = oficinasVisiveis(painel, paginaOficinas);
  const paginasOficinas = paginas(painel.oficinas.length, MH_OFICINAS_POR_PAGINA);
  const indiceOficinas = paginasOficinas <= 1 ? 0 : ((paginaOficinas % paginasOficinas) + paginasOficinas) % paginasOficinas;
  const indiceTec = paginasTec <= 1 ? 0 : ((paginaTecnicos % paginasTec) + paginasTec) % paginasTec;
  const maxFaixa = Math.max(1, ...painel.faixas.map((faixa) => faixa.total));
  const totalChips = painel.oficinas.reduce((soma, oficina) => soma + oficina.abertas, 0);
  const chipAtivo = (nome: string | null) => {
    if (!nome) return !painel.oficinaSelecionada;
    return normalizeOficina(nome) === normalizeOficina(painel.oficinaSelecionada);
  };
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
      relogio={relogio}
      minutos={minutos}
      aviso={aviso}
      estiloFrame={estiloFrame}
      mioloClass="sala-miolo sala-mh-miolo"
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
        <div className="sala-cartao sala-mh-kpi">
          <div className="sala-rotulo-bloco">OS ABERTAS</div>
          <div className="sala-numero">{painel.kpis.abertas}</div>
          <div className="sala-mh-sub">prediais · pela situação</div>
        </div>
        <div className="sala-cartao sala-mh-kpi atraso">
          <div className="sala-rotulo-bloco">ATRASADAS</div>
          <div className="sala-numero">{painel.kpis.atrasadas}</div>
          <div className="sala-mh-sub">acima do prazo da prioridade</div>
        </div>
        <div className="sala-cartao sala-mh-kpi atraso">
          <div className="sala-rotulo-bloco">ALTA ATRASADA</div>
          <div className="sala-numero">{painel.kpis.altaAtrasadas}</div>
          <div className="sala-mh-sub">prazo de 2 dias</div>
        </div>
        <div className="sala-cartao sala-mh-kpi">
          <div className="sala-rotulo-bloco">IDADE MÉDIA</div>
          <div className="sala-numero">{mediaDias(painel.kpis.idadeMediaDias)}</div>
          <div className="sala-mh-sub">desde a abertura</div>
        </div>
        <div className="sala-cartao sala-mh-kpi">
          <div className="sala-rotulo-bloco">MAIS ANTIGA</div>
          <div className="sala-numero">{painel.kpis.maisAntiga ? `${painel.kpis.maisAntiga.idadeDias}d` : "—"}</div>
          <div className="sala-mh-sub" title={painel.kpis.maisAntiga?.setor}>
            {painel.kpis.maisAntiga ? `OS ${painel.kpis.maisAntiga.os} · ${painel.kpis.maisAntiga.oficina}` : "sem abertura"}
          </div>
        </div>
      </div>

      <nav className="sala-mh-chips" aria-label="Oficinas">
        <a className={chipAtivo(null) ? "sala-pill ativa" : "sala-pill"} href={hrefManutencaoHospitalar("painel", null, demo)}>
          <span className="sala-mh-chip-nome">Todas</span>
          <b className="sala-mh-chip-n">{totalChips}</b>
        </a>
        {chips.map((oficina: OficinaChipMh) => (
          <a
            key={oficina.nome}
            className={chipAtivo(oficina.nome) ? "sala-pill ativa" : "sala-pill"}
            href={hrefManutencaoHospitalar("painel", oficina.nome, demo)}
            title={oficina.nome}
            aria-current={chipAtivo(oficina.nome) ? "page" : undefined}
          >
            <span className="sala-mh-chip-nome">{oficina.nome}</span>
            <b className="sala-mh-chip-n">{oficina.abertas}</b>
          </a>
        ))}
        {paginasOficinas > 1 ? <span className="sala-mh-pagina">{indiceOficinas + 1}/{paginasOficinas}</span> : null}
      </nav>

      <section className="sala-cartao sala-mh-cartao" aria-label="Alta prioridade atrasada">
        <div className="sala-mh-cabeca">
          <div className="sala-rotulo-bloco">ALTA PRIORIDADE · ATRASADAS</div>
          <span className="sala-mh-total">{topo(painel.altaAtrasadas.length, painel.altaAtrasadasTotal)}</span>
        </div>
        <p className="sala-mh-dica">OS · setor · oficina · técnico · prioridade · abertura · situação · idade</p>
        {painel.altaAtrasadas.length === 0 ? <p className="sala-mh-vazio">Nenhuma alta prioridade atrasada.</p> : null}
        <div className="sala-mh-lista">
          {painel.altaAtrasadas.map((linha) => (
            <LinhaLarga key={linha.os} linha={linha} />
          ))}
        </div>
      </section>

      <div className="sala-mh-par">
        <section className="sala-cartao sala-mh-cartao" aria-label="Prioridade normal">
          <div className="sala-mh-cabeca">
            <div className="sala-rotulo-bloco">PRIORIDADE NORMAL</div>
            <span className="sala-mh-total">{topo(painel.normais.length, painel.normaisTotal)}</span>
          </div>
          <p className="sala-mh-dica">mais antigas primeiro · OS · setor · oficina · idade</p>
          {painel.normais.length === 0 ? <p className="sala-mh-vazio">Nenhuma OS de prioridade normal.</p> : null}
          <div className="sala-mh-lista">
            {painel.normais.map((linha) => (
              <LinhaMeia key={linha.os} linha={linha} />
            ))}
          </div>
        </section>
        <section className="sala-cartao sala-mh-cartao" aria-label="Dez mais antigas">
          <div className="sala-mh-cabeca">
            <div className="sala-rotulo-bloco">10 MAIS ANTIGAS</div>
            <span className="sala-mh-total">{painel.maisAntigas.length}</span>
          </div>
          <p className="sala-mh-dica">qualquer prioridade · OS · setor · oficina · idade</p>
          {painel.maisAntigas.length === 0 ? <p className="sala-mh-vazio">{vazioLista}</p> : null}
          <div className="sala-mh-lista">
            {painel.maisAntigas.map((linha) => (
              <LinhaMeia key={`antiga-${linha.os}`} linha={linha} />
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
              <div key={tecnico.tecnico} className="sala-mh-linha sala-mh-tec">
                <span className="sala-mh-nome" title={tecnico.tecnico}>{tecnico.tecnico}</span>
                <span className="sala-mh-conta">{tecnico.abertas}</span>
                <span className={tecnico.atrasadas > 0 ? "sala-mh-conta atraso" : "sala-mh-conta"}>{tecnico.atrasadas}</span>
                <span className="sala-mh-idade">{tecnico.maisAntigaDias == null ? "—" : `${tecnico.maisAntigaDias}d`}</span>
              </div>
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
              <span className="sala-mh-faixa-nome">{faixa.label}</span>
              <div className="sala-mh-trilho" aria-hidden>
                {faixa.partes.filter((parte) => parte.total > 0).map((parte) => (
                  <i
                    key={parte.faixa}
                    style={{ width: `${(parte.total / maxFaixa) * 100}%`, background: COR_PRIORIDADE[parte.faixa] }}
                  />
                ))}
              </div>
              <span className="sala-mh-faixa-num">{faixa.total}</span>
            </div>
          ))}
        </section>
      </div>
    </MolduraMh>
  );
}
