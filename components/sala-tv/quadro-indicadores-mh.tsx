import type { CSSProperties, ReactNode } from "react";
import { ChipsOficinasMh } from "@/components/sala-tv/chips-oficinas-mh";
import { MolduraMh } from "@/components/sala-tv/moldura-mh";
import type { OficinaChipMh } from "@/lib/manutencao-hospitalar/agregar";
import { chaveCalor, chaveMaterial, chavePreventiva, chaveSemana, chaveTempo } from "@/lib/manutencao-hospitalar/drill";
import {
  META_ATENDIMENTO_HORAS,
  META_CONCLUSAO_DIAS,
  rotuloAtendimento,
  rotuloConclusao,
  type CalorMh,
  type PainelIndicadoresMh,
  type SemanaBacklogMh,
} from "@/lib/manutencao-hospitalar/indicadores";
import { rotuloPeriodoMh, type PeriodoMh } from "@/lib/manutencao-hospitalar/periodo";

function corCelula(valor: number, maximo: number) {
  if (valor <= 0 || maximo <= 0) return { background: "#F7F9FC", color: "#4E6079" };
  const peso = valor / maximo;
  return {
    background: `color-mix(in srgb, #2C66AB ${Math.round(peso * 100)}%, #F7F9FC)`,
    color: peso > 0.55 ? "#FFFFFF" : "#12233A",
  };
}

function BarraMeta({
  valor,
  meta,
  maximo,
  rotulo,
}: {
  valor: number | null;
  meta: number;
  maximo: number;
  rotulo: string;
}) {
  const escala = Math.max(meta, maximo, 1);
  const largura = valor == null ? 0 : Math.min(100, (valor / escala) * 100);
  const marca = Math.min(98, (meta / escala) * 100);
  const acima = valor != null && valor > meta;
  return (
    <div className="sala-mh-meta">
      <div className="sala-mh-trilho sala-mh-trilho-meta">
        <i style={{ width: `${largura}%`, background: acima ? "#D9620F" : "#2C66AB" }} />
        <b className="sala-mh-marca" style={{ left: `${marca}%` }} />
      </div>
      <span className={acima ? "sala-mh-meta-num atraso" : "sala-mh-meta-num"}>{rotulo}</span>
    </div>
  );
}

function Backlog({ semanas, onDrill }: { semanas: SemanaBacklogMh[]; onDrill: (chave: string, titulo: string) => void }) {
  const maxFluxo = Math.max(1, ...semanas.flatMap((semana) => [semana.entradas, semana.saidas]));
  const maxBacklog = Math.max(1, ...semanas.map((semana) => semana.backlog));
  const pontos = semanas
    .map((semana, indice) => {
      const x = ((indice + 0.5) / semanas.length) * 100;
      const y = 100 - (semana.backlog / maxBacklog) * 88 - 6;
      return `${x},${y}`;
    })
    .join(" ");
  return (
    <div className="sala-mh-backlog">
      <div className="sala-mh-backlog-plot">
        {semanas.map((semana) => (
          <div key={semana.inicio} className="sala-mh-semana" title={`backlog ${semana.backlog}`}>
            <div className="sala-mh-semana-barras">
              <button
                type="button"
                className="entrada sala-mh-clicavel"
                style={{ height: `${(semana.entradas / maxFluxo) * 100}%` }}
                aria-label={`Entradas ${semana.rotulo}: ${semana.entradas}`}
                onClick={() => onDrill(chaveSemana(semana.inicio, "entradas"), `Entradas · ${semana.rotulo}`)}
              />
              <button
                type="button"
                className="saida sala-mh-clicavel"
                style={{ height: `${(semana.saidas / maxFluxo) * 100}%` }}
                aria-label={`Saídas ${semana.rotulo}: ${semana.saidas}`}
                onClick={() => onDrill(chaveSemana(semana.inicio, "saidas"), `Saídas · ${semana.rotulo}`)}
              />
            </div>
            <button
              type="button"
              className="sala-mh-clicavel"
              onClick={() => onDrill(chaveSemana(semana.inicio, "backlog"), `Backlog · ${semana.rotulo}`)}
            >
              {semana.rotulo}
            </button>
          </div>
        ))}
        <svg className="sala-mh-backlog-linha" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <polyline points={pontos} fill="none" stroke="#A3123A" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
    </div>
  );
}

function Mapa({ calor, onDrill }: { calor: CalorMh; onDrill: (chave: string, titulo: string) => void }) {
  if (!calor.setores.length) return <p className="sala-mh-vazio">Sem OS para o mapa.</p>;
  return (
    <div
      className="sala-mh-calor"
      style={{ gridTemplateColumns: `minmax(120px, 1.1fr) repeat(${calor.oficinas.length}, minmax(0, 1fr))` }}
    >
      <span />
      {calor.oficinas.map((oficina) => (
        <span key={oficina} className="sala-mh-calor-col" title={oficina}>
          {oficina}
        </span>
      ))}
      {calor.setores.map((setor, linha) => (
        <div key={setor} className="sala-mh-calor-linha">
          <span className="sala-mh-calor-setor" title={setor}>
            {setor}
          </span>
          {calor.oficinas.map((oficina, coluna) => {
            const valor = calor.valores[linha]?.[coluna] ?? 0;
            const cor = corCelula(valor, calor.maximo);
            return (
              <button
                key={oficina}
                type="button"
                className="sala-mh-calor-cel sala-mh-clicavel"
                style={cor}
                aria-label={`${setor} · ${oficina}: ${valor}`}
                onClick={() => onDrill(chaveCalor(setor, oficina), `${setor} · ${oficina}`)}
              >
                {valor}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function QuadroIndicadoresMh({
  painel,
  aviso,
  demo,
  oficinaQuery,
  periodo,
  relogio,
  minutos,
  estiloFrame,
  oficinas,
  paginaOficinas,
  onDrill,
  overlay,
}: {
  painel: PainelIndicadoresMh;
  aviso: string | null;
  demo: boolean;
  oficinaQuery: string;
  periodo: PeriodoMh;
  relogio: string;
  minutos: number | null;
  estiloFrame?: CSSProperties;
  oficinas: OficinaChipMh[];
  paginaOficinas: number;
  onDrill: (chave: string, titulo: string) => void;
  overlay?: ReactNode;
}) {
  const maxAtendimento = Math.max(META_ATENDIMENTO_HORAS, ...painel.tempos.map((item) => item.atendimentoHoras ?? 0));
  const maxConclusao = Math.max(META_CONCLUSAO_DIAS, ...painel.tempos.map((item) => item.conclusaoDias ?? 0));
  const tempos = painel.tempos.slice(0, 8);
  const materiais = painel.materiais.slice(0, 6);
  const preventivas = painel.preventivas?.slice(0, 5) ?? null;
  const filtro = painel.oficinaAusente
    ? "Oficina não encontrada nas OS."
    : painel.oficinaSelecionada
      ? painel.oficinaSelecionada
      : "todas as oficinas";

  return (
    <MolduraMh
      tela="indicadores"
      demo={demo}
      oficina={oficinaQuery}
      periodo={periodo}
      relogio={relogio}
      minutos={minutos}
      aviso={aviso}
      estiloFrame={estiloFrame}
      mioloClass="sala-miolo sala-mh-miolo sala-mh-ind"
      overlay={overlay}
      rodape={
        <>
          <span>Atendimento <b>24h</b></span>
          <span>Conclusão <b>7d</b></span>
          <span>{rotuloPeriodoMh(periodo)}</span>
          <span>{filtro}</span>
        </>
      }
    >
      <ChipsOficinasMh
        tela="indicadores"
        demo={demo}
        oficinas={oficinas}
        selecionada={painel.oficinaSelecionada}
        ausente={painel.oficinaAusente}
        pagina={paginaOficinas}
        periodo={periodo}
      />
      <div className="sala-mh-ind-row tempos">
        <section className="sala-cartao sala-mh-cartao" aria-label="Tempo médio por oficina">
          <div className="sala-mh-cabeca">
            <div className="sala-rotulo-bloco">TEMPO MÉDIO POR OFICINA</div>
          </div>
          <p className="sala-mh-dica">Da abertura até o primeiro atendimento e até concluir a OS · {rotuloPeriodoMh(periodo)}</p>
          <p className="sala-mh-dica sala-mh-legenda-meta">
            <i className="acima" /> laranja acima da meta
            <i className="dentro" /> azul dentro dela
            <i className="traco" /> o traço é a meta
          </p>
          {tempos.length === 0 ? <p className="sala-mh-vazio">Sem OS com data para calcular.</p> : null}
          <div className="sala-mh-lista">
            <div className="sala-mh-tempo sala-mh-tempo-head">
              <span />
              <span>1º atendimento (meta 24h)</span>
              <span>Conclusão (meta 7d)</span>
            </div>
            {tempos.map((item) => (
              <div key={item.oficina} className="sala-mh-tempo">
                <button type="button" className="sala-mh-nome sala-mh-clicavel" title={item.oficina} onClick={() => onDrill(chaveTempo(item.oficina), `Tempo · ${item.oficina}`)}>
                  {item.oficina}
                </button>
                <button type="button" className="sala-mh-clicavel" onClick={() => onDrill(chaveTempo(item.oficina, "atendimento"), `Atendimento · ${item.oficina}`)}>
                  <BarraMeta valor={item.atendimentoHoras} meta={META_ATENDIMENTO_HORAS} maximo={maxAtendimento} rotulo={rotuloAtendimento(item.atendimentoHoras)} />
                </button>
                <button type="button" className="sala-mh-clicavel" onClick={() => onDrill(chaveTempo(item.oficina, "conclusao"), `Conclusão · ${item.oficina}`)}>
                  <BarraMeta valor={item.conclusaoDias} meta={META_CONCLUSAO_DIAS} maximo={maxConclusao} rotulo={rotuloConclusao(item.conclusaoDias)} />
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="sala-mh-ind-row meio">
        <section className="sala-cartao sala-mh-cartao" aria-label="Mapa de calor">
          <div className="sala-mh-cabeca">
            <div className="sala-rotulo-bloco">SETORES · OFICINAS</div>
            <span className="sala-mh-total">8 com mais OS</span>
          </div>
          <p className="sala-mh-dica">{rotuloPeriodoMh(periodo)} · pela data de abertura</p>
          <Mapa calor={painel.calor} onDrill={onDrill} />
        </section>
        <section className="sala-cartao sala-mh-cartao" aria-label="Aguardando material">
          <div className="sala-mh-cabeca">
            <div className="sala-rotulo-bloco">AGUARDANDO MATERIAL</div>
            <button type="button" className="sala-mh-total sala-mh-clicavel" onClick={() => onDrill("materiais", "Aguardando material")}>
              {painel.materiais.length}
            </button>
          </div>
          <p className="sala-mh-dica">pendência de material, peça ou compra · dias parados</p>
          {materiais.length === 0 ? <p className="sala-mh-vazio">Nenhuma OS nessa pendência.</p> : null}
          <div className="sala-mh-lista">
            {materiais.map((item) => (
              <button key={item.os} type="button" className="sala-mh-linha sala-mh-mat sala-mh-clicavel" onClick={() => onDrill(chaveMaterial(item.os), `OS ${item.os}`)}>
                <span className="sala-mh-os-num">{item.os}</span>
                <span className="sala-mh-duas">
                  <b title={item.setor}>{item.setor}</b>
                  <small title={item.texto}>{item.oficina} · {item.texto}</small>
                </span>
                <span className="sala-mh-idade">{item.dias}d</span>
              </button>
            ))}
          </div>
        </section>
      </div>

      <div className={preventivas ? "sala-mh-ind-row base" : "sala-mh-ind-row base sem-prev"}>
        <section className="sala-cartao sala-mh-cartao" aria-label="Backlog semanal">
          <div className="sala-mh-cabeca">
            <div className="sala-rotulo-bloco">BACKLOG · 12 SEMANAS</div>
            <span className="sala-mh-total">
              agora {painel.semanas.at(-1)?.backlog ?? 0}
            </span>
          </div>
          <p className="sala-mh-dica">barras: entradas em azul e saídas em verde · linha: backlog no fim da semana</p>
          <Backlog semanas={painel.semanas} onDrill={onDrill} />
        </section>
        {preventivas ? (
          <section className="sala-cartao sala-mh-cartao" aria-label="Preventivas prediais">
            <div className="sala-mh-cabeca">
              <div className="sala-mh-cabeca-titulo">
                <div className="sala-rotulo-bloco">PREVENTIVAS VENCENDO</div>
                <span className="sala-mh-nota">hospital inteiro</span>
              </div>
              <span className="sala-mh-total">{painel.preventivas?.length ?? 0}</span>
            </div>
            <p className="sala-mh-dica">cronograma predial · vencidas ou nos próximos 30 dias</p>
            {preventivas.length === 0 ? <p className="sala-mh-vazio">Nenhuma preventiva predial nesse prazo.</p> : null}
            <div className="sala-mh-lista">
              {preventivas.map((item) => (
                <button
                  key={`${item.equipamento}-${item.proxima}`}
                  type="button"
                  className="sala-mh-linha sala-mh-prev sala-mh-clicavel"
                  onClick={() => onDrill(chavePreventiva(item.equipamento, item.setor), `Preventiva · ${item.equipamento}`)}
                >
                  <span className="sala-mh-duas">
                    <b title={item.equipamento}>{item.equipamento}</b>
                    <small>{item.setor} · {item.proxima}</small>
                  </span>
                  <span className={item.dias > 0 ? "sala-mh-idade atraso" : "sala-mh-idade"}>
                    {item.dias > 0 ? `há ${item.dias}d` : item.dias === 0 ? "hoje" : `em ${-item.dias}d`}
                  </span>
                </button>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </MolduraMh>
  );
}
