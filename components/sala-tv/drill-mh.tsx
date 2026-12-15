"use client";

import { useState } from "react";
import { aplicarListaDrill, type ColunaDrillMh, type LinhaDrillMh, type OrdemDrillMh } from "@/lib/manutencao-hospitalar/drill";

const COLUNAS: Array<{ id: ColunaDrillMh; rotulo: string }> = [
  { id: "os", rotulo: "OS" },
  { id: "abertura", rotulo: "Abertura" },
  { id: "dias", rotulo: "Dias" },
  { id: "oficina", rotulo: "Oficina" },
  { id: "setor", rotulo: "Setor" },
  { id: "prioridade", rotulo: "Prioridade" },
  { id: "tecnico", rotulo: "Técnico" },
  { id: "situacao", rotulo: "Situação" },
  { id: "descricao", rotulo: "Descrição" },
];

export function ModalListaMh({
  titulo,
  linhas,
  onFechar,
  onOs,
}: {
  titulo: string;
  linhas: LinhaDrillMh[];
  onFechar: () => void;
  onOs: (os: string) => void;
}) {
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<OrdemDrillMh>({ coluna: "dias", direcao: "desc" });
  const visiveis = aplicarListaDrill(linhas, busca, ordem);
  const ordenar = (coluna: ColunaDrillMh) => {
    setOrdem((atual) =>
      atual.coluna === coluna
        ? { coluna, direcao: atual.direcao === "asc" ? "desc" : "asc" }
        : { coluna, direcao: coluna === "os" || coluna === "abertura" ? "asc" : "desc" },
    );
  };

  return (
    <div className="sala-drill-overlay" role="dialog" aria-modal="true" aria-label={titulo}>
      <button type="button" className="sala-drill-backdrop" onClick={onFechar} aria-label="Fechar lista" tabIndex={-1} />
      <div className="sala-drill-sheet sala-mh-drill-sheet">
        <div className="sala-drill-sheet-cabecalho">
          <div className="sala-drill-sheet-titulo">
            <span className="sala-drill-sheet-chip">selecionado</span>
            <div className="sala-drill-sheet-heading">
              <div>
                <div className="sala-rotulo-bloco">{titulo}</div>
                <div className="sala-numero sala-drill-sheet-qtd">{linhas.length} OS</div>
              </div>
            </div>
          </div>
          <button type="button" className="sala-drill-limpar sala-drill-fechar" onClick={onFechar} autoFocus>
            Fechar · Esc
          </button>
        </div>
        <div className="sala-mh-drill-busca">
          <input
            value={busca}
            onChange={(evento) => setBusca(evento.target.value)}
            placeholder="Buscar OS, setor, técnico…"
            aria-label="Buscar na lista"
          />
          <span>{busca.trim() ? `${visiveis.length} de ${linhas.length}` : `${linhas.length} OS`}</span>
        </div>
        <div className="sala-drill-sheet-lista">
          {linhas.length === 0 ? <p className="sala-mh-vazio">Nenhuma OS neste recorte.</p> : null}
          {linhas.length > 0 && visiveis.length === 0 ? <p className="sala-mh-vazio">Nenhuma OS com esta busca.</p> : null}
          {visiveis.length > 0 ? (
            <table className="sala-mh-drill-tabela">
              <thead>
                <tr>
                  {COLUNAS.map((coluna) => (
                    <th key={coluna.id} aria-sort={ordem.coluna === coluna.id ? (ordem.direcao === "asc" ? "ascending" : "descending") : "none"}>
                      <button type="button" className="sala-mh-clicavel" onClick={() => ordenar(coluna.id)}>
                        {coluna.rotulo}
                        {ordem.coluna === coluna.id ? (ordem.direcao === "asc" ? " ↑" : " ↓") : ""}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visiveis.map((linha) => (
                  <tr key={linha.os}>
                    <td>
                      <button type="button" className="sala-mh-drill-os sala-mh-clicavel" onClick={() => onOs(linha.os)}>
                        {linha.os}
                      </button>
                    </td>
                    <td>{linha.abertura}</td>
                    <td>{linha.diasTexto}</td>
                    <td title={linha.oficina}>{linha.oficina}</td>
                    <td title={linha.setor}>{linha.setor}</td>
                    <td title={linha.prioridade}>{linha.prioridade}</td>
                    <td title={linha.tecnico}>{linha.tecnico}</td>
                    <td>{linha.situacao}</td>
                    <td title={linha.descricao}>{linha.descricao}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function ModalDetalheMh({ linha, onFechar, onVoltar }: { linha: LinhaDrillMh; onFechar: () => void; onVoltar?: () => void }) {
  const equipamento = linha.campos.find((campo) => campo.rotulo === "Equipamento")?.valor ?? linha.descricao;
  return (
    <div className="sala-os-detalhe-overlay" role="dialog" aria-modal="true" aria-label={`OS ${linha.os}`}>
      <button type="button" className="sala-drill-backdrop" onClick={onFechar} aria-label="Fechar detalhe da OS" tabIndex={-1} />
      <div className="sala-os-detalhe-sheet">
        <div className="sala-drill-sheet-cabecalho">
          <div className="sala-drill-sheet-titulo">
            <span className="sala-drill-sheet-chip">detalhe da OS</span>
            <div className="sala-drill-sheet-heading">
              <div>
                <div className="sala-numero sala-os-detalhe-numero">{linha.os}</div>
                <div className="sala-os-detalhe-equip">{equipamento}</div>
                <small className="sala-os-detalhe-meta">
                  {linha.setor} · {linha.oficina} · {linha.diasTexto}
                </small>
              </div>
            </div>
          </div>
          <div className="sala-os-detalhe-acoes">
            {onVoltar ? (
              <button type="button" className="sala-drill-limpar" onClick={onVoltar}>
                Voltar
              </button>
            ) : null}
            <button type="button" className="sala-drill-limpar sala-drill-fechar" onClick={onFechar} autoFocus>
              Fechar · Esc
            </button>
          </div>
        </div>
        <div className="sala-os-detalhe-corpo">
          <div className="sala-os-grade">
            {linha.campos.map((campo) => (
              <div key={campo.rotulo} className="sala-os-campo">
                <span className="sala-os-campo-rotulo">{campo.rotulo}</span>
                <span className="sala-os-campo-valor">{campo.valor}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
