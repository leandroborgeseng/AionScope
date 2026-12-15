import type { CSSProperties } from "react";
import { MolduraMh } from "@/components/sala-tv/moldura-mh";
import {
  META_ATENDIMENTO_HORAS,
  META_CONCLUSAO_DIAS,
  type CalorMh,
  type PainelIndicadoresMh,
  type SemanaBacklogMh,
} from "@/lib/manutencao-hospitalar/indicadores";

function numero(valor: number | null, unidade: string) {
  if (valor == null) return "—";
  return `${valor.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}${unidade}`;
}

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
  unidade,
}: {
  valor: number | null;
  meta: number;
  maximo: number;
  unidade: string;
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
      <span className={acima ? "sala-mh-meta-num atraso" : "sala-mh-meta-num"}>{numero(valor, unidade)}</span>
    </div>
  );
}

function Backlog({ semanas }: { semanas: SemanaBacklogMh[] }) {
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
              <i className="entrada" style={{ height: `${(semana.entradas / maxFluxo) * 100}%` }} />
              <i className="saida" style={{ height: `${(semana.saidas / maxFluxo) * 100}%` }} />
            </div>
            <span>{semana.rotulo}</span>
          </div>
        ))}
        <svg className="sala-mh-backlog-linha" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <polyline points={pontos} fill="none" stroke="#A3123A" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
    </div>
  );
}

function Mapa({ calor }: { calor: CalorMh }) {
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
              <span key={oficina} className="sala-mh-calor-cel" style={cor}>
                {valor}
              </span>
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
  relogio,
  minutos,
  estiloFrame,
}: {
  painel: PainelIndicadoresMh;
  aviso: string | null;
  demo: boolean;
  oficinaQuery: string;
  relogio: string;
  minutos: number | null;
  estiloFrame?: CSSProperties;
}) {
  const maxAtendimento = Math.max(META_ATENDIMENTO_HORAS, ...painel.tempos.map((item) => item.atendimentoHoras ?? 0));
  const maxConclusao = Math.max(META_CONCLUSAO_DIAS, ...painel.tempos.map((item) => item.conclusaoDias ?? 0));
  const tempos = painel.tempos.slice(0, 8);
  const reincidencias = painel.reincidencias.slice(0, 6);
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
      relogio={relogio}
      minutos={minutos}
      aviso={aviso}
      estiloFrame={estiloFrame}
      mioloClass="sala-miolo sala-mh-miolo sala-mh-ind"
      rodape={
        <>
          <span>Atendimento <b>24h</b></span>
          <span>Conclusão <b>7d</b></span>
          <span>Reincidência <b>3 OS / 90d</b></span>
          <span>{filtro}</span>
        </>
      }
    >
      <div className="sala-mh-ind-row tempos">
        <section className="sala-cartao sala-mh-cartao" aria-label="Tempo médio por oficina">
          <div className="sala-mh-cabeca">
            <div className="sala-rotulo-bloco">TEMPO MÉDIO POR OFICINA</div>
            <span className="sala-mh-total">meta 24h · 7d</span>
          </div>
          <p className="sala-mh-dica">atendimento até o 1º DataDoAtendimento · conclusão até Fechamento ou DataDaSolucao</p>
          {tempos.length === 0 ? <p className="sala-mh-vazio">Sem OS com data para calcular.</p> : null}
          <div className="sala-mh-lista">
            {tempos.map((item) => (
              <div key={item.oficina} className="sala-mh-tempo">
                <span className="sala-mh-nome" title={item.oficina}>{item.oficina}</span>
                <BarraMeta valor={item.atendimentoHoras} meta={META_ATENDIMENTO_HORAS} maximo={maxAtendimento} unidade="h" />
                <BarraMeta valor={item.conclusaoDias} meta={META_CONCLUSAO_DIAS} maximo={maxConclusao} unidade="d" />
              </div>
            ))}
          </div>
        </section>
        <section className="sala-cartao sala-mh-cartao" aria-label="Reincidência">
          <div className="sala-mh-cabeca">
            <div className="sala-rotulo-bloco">REINCIDÊNCIA</div>
            <span className="sala-mh-total">{painel.reincidencias.length}</span>
          </div>
          <p className="sala-mh-dica">mesmo setor com 3 ou mais OS em 90 dias</p>
          {reincidencias.length === 0 ? <p className="sala-mh-vazio">Nenhum setor nessa faixa.</p> : null}
          <div className="sala-mh-lista">
            {reincidencias.map((item) => (
              <div key={`${item.oficina}-${item.setor}`} className="sala-mh-linha sala-mh-reinc">
                <span className="sala-mh-duas">
                  <b title={item.setor}>{item.setor}</b>
                  <small>{item.oficina}</small>
                </span>
                <span className="sala-mh-idade">{item.quantidade}</span>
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
          <Mapa calor={painel.calor} />
        </section>
        <section className="sala-cartao sala-mh-cartao" aria-label="Aguardando material">
          <div className="sala-mh-cabeca">
            <div className="sala-rotulo-bloco">AGUARDANDO MATERIAL</div>
            <span className="sala-mh-total">{painel.materiais.length}</span>
          </div>
          <p className="sala-mh-dica">pendência de material, peça ou compra · dias parados</p>
          {materiais.length === 0 ? <p className="sala-mh-vazio">Nenhuma OS nessa pendência.</p> : null}
          <div className="sala-mh-lista">
            {materiais.map((item) => (
              <div key={item.os} className="sala-mh-linha sala-mh-mat">
                <span className="sala-mh-os-num">{item.os}</span>
                <span className="sala-mh-duas">
                  <b title={item.setor}>{item.setor}</b>
                  <small title={item.texto}>{item.oficina} · {item.texto}</small>
                </span>
                <span className="sala-mh-idade">{item.dias}d</span>
              </div>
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
          <Backlog semanas={painel.semanas} />
        </section>
        {preventivas ? (
          <section className="sala-cartao sala-mh-cartao" aria-label="Preventivas prediais">
            <div className="sala-mh-cabeca">
              <div className="sala-rotulo-bloco">PREVENTIVAS VENCENDO</div>
              <span className="sala-mh-total">{painel.preventivas?.length ?? 0}</span>
            </div>
            <p className="sala-mh-dica">cronograma predial · vencidas ou nos próximos 30 dias</p>
            {preventivas.length === 0 ? <p className="sala-mh-vazio">Nenhuma preventiva predial nesse prazo.</p> : null}
            <div className="sala-mh-lista">
              {preventivas.map((item) => (
                <div key={`${item.equipamento}-${item.proxima}`} className="sala-mh-linha sala-mh-prev">
                  <span className="sala-mh-duas">
                    <b title={item.equipamento}>{item.equipamento}</b>
                    <small>{item.setor} · {item.proxima}</small>
                  </span>
                  <span className={item.dias > 0 ? "sala-mh-idade atraso" : "sala-mh-idade"}>
                    {item.dias > 0 ? `há ${item.dias}d` : item.dias === 0 ? "hoje" : `em ${-item.dias}d`}
                  </span>
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </MolduraMh>
  );
}
