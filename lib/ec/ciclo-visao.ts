/**
 * Visão do Ciclo de vida compartilhada pela tela e pelo PDF.
 * Os números saem dos buckets do snapshot (mesma carga da TV).
 */
import { rotuloJanelaOs, type ContagemOs3Anos } from "@/lib/ec/ciclo-os";
import { contagemPt, parseMoeda, semAcento } from "@/lib/ec/texto";
import type { CicloPrevisaoAno, SalaSnapshot } from "@/lib/ec/snapshot-tipos";

/** Cores da Sala (docs/design/sala/tokens.css), as mesmas da tela. */
export const CORES_CICLO = {
  azul: "#2C66AB",
  azulEscuro: "#1D4A80",
  verde: "#97C752",
  texto: "#12233A",
  texto2: "#4E6079",
  fundo: "#F3F6FA",
  borda: "#DCE4EE",
  trilho: "#E3EAF3",
  alerta: "#D9620F",
  branco: "#FFFFFF",
} as const;

export type FiltroCiclo = {
  setor: string;
  ano: string;
};

export type LinhaEquipamentoCiclo = {
  origem: "EOL" | "EOS";
  ano: string;
  tag: string;
  equipamento: string;
  setor: string;
  data: string;
  valor: string;
  substituivel: boolean;
  os3Anos: ContagemOs3Anos | null;
};

export type GrupoSetorCiclo = {
  setor: string;
  linhas: LinhaEquipamentoCiclo[];
  subtotal: {
    equipamentos: number;
    substituiveis: number;
    /** Soma dos valores de substituição das linhas. */
    valor: number;
    /** Soma das OS dos substituíveis com histórico. */
    os: ContagemOs3Anos;
    /** Substituíveis sem histórico de OS (API indisponível). */
    semHistorico: number;
  };
};

export type DocumentoCiclo = {
  titulo: "Ciclo de vida";
  setorRotulo: string;
  anoRotulo: string;
  geradoEm: string;
  usuario: string;
  /** Janela de OS em meses (24 até o histórico próprio cobrir 36). */
  janelaOsMeses: number;
  /** Linha de PDF_TITULAR, ou null se a env está ausente/vazia. */
  titular: string | null;
  resumo: {
    valorParque: string;
    emCiclo: number;
    eolHorizonte: number;
    eosHorizonte: number;
    fimDeServico: number;
    equipamentos: number;
    substituiveis: number;
  };
  eol: CicloPrevisaoAno[];
  eos: CicloPrevisaoAno[];
  fimDeVida: SalaSnapshot["ciclo"]["fimDeVida"];
  histograma: SalaSnapshot["ciclo"]["histograma"];
  valorParqueNumero: number;
  equipamentos: LinhaEquipamentoCiclo[];
  /** Mesmos equipamentos, agrupados por setor (A–Z) com subtotais. */
  grupos: GrupoSetorCiclo[];
};

export function formatoMoedaCurto(valor: number) {
  if (!Number.isFinite(valor) || valor <= 0) return "—";
  return valor.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  });
}

export function pctParque(investimento: number, valorParque: number) {
  if (!valorParque || valorParque <= 0 || !investimento) return 0;
  return Math.round((investimento / valorParque) * 1000) / 10;
}

export function formatarGeracao(instante: Date) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(instante);
}

/**
 * Linha do titular (PDF_TITULAR). Ausente, vazia ou só espaços → null.
 * Não registra o valor.
 */
export function linhaTitularPdf(bruto: string | null | undefined = process.env.PDF_TITULAR) {
  if (typeof bruto !== "string") return null;
  const texto = bruto.trim();
  if (!texto) return null;
  return texto.slice(0, 160);
}

export function anoDoDrill(drillId: string | null | undefined) {
  const match = /^ciclo\.(eol|eos)\.(\d{4})$/.exec(drillId ?? "");
  return match?.[2] ?? "";
}

/** Ao abrir um ano na tela, o filtro de ano do PDF nasce desse ano. */
export function adotarAnoDoDrill(atual: FiltroCiclo, drillId: string | null | undefined): FiltroCiclo {
  const ano = anoDoDrill(drillId);
  if (!ano || atual.ano === ano) return atual;
  return { ...atual, ano };
}

export function filtroCicloDe(setor: string | null | undefined, ano: string | null | undefined): FiltroCiclo {
  const setorLimpo = (setor ?? "").trim();
  const anoLimpo = (ano ?? "").trim();
  return {
    setor: setorLimpo.slice(0, 80),
    ano: /^\d{4}$/.test(anoLimpo) ? anoLimpo : "",
  };
}

export function mesmoSetor(setorItem: string | null | undefined, setorFiltro: string) {
  if (!setorFiltro.trim()) return true;
  return semAcento(setorItem) === semAcento(setorFiltro);
}

export function opcoesFiltroCiclo(ciclo: SalaSnapshot["ciclo"]) {
  const setores = new Set<string>();
  for (const bucket of [...ciclo.previsaoEol, ...ciclo.previsaoEos]) {
    for (const item of bucket.itens) {
      if (item.setor && item.setor !== "—") setores.add(item.setor);
    }
  }
  return {
    setores: [...setores].sort((a, b) => a.localeCompare(b, "pt-BR")),
    anos: ciclo.previsaoEol.map((bucket) => bucket.ano),
  };
}

export function textoContagemOs(contagem: ContagemOs3Anos) {
  return [
    String(contagem.total),
    contagemPt(contagem.corretivas, "corretiva", "corretivas"),
    contagemPt(contagem.preventivas, "preventiva", "preventivas"),
    contagemPt(contagem.calibracoes, "calibração", "calibrações"),
    `${contagem.segurancaEletrica} seg. elétrica`,
  ].join(" · ");
}

export function textoOs3Anos(contagem: ContagemOs3Anos | null | undefined, janelaMeses?: number | null) {
  if (!contagem) return null;
  return `OS ${rotuloJanelaOs(janelaMeses)}: ${textoContagemOs(contagem)}`;
}

function bucketFiltrado(bucket: CicloPrevisaoAno, filtro: FiltroCiclo, aplicarAno: boolean): CicloPrevisaoAno {
  if (aplicarAno && filtro.ano && bucket.ano !== filtro.ano) {
    return { ...bucket, quantidade: 0, investimento: 0, itens: [] };
  }
  if (!filtro.setor) return bucket;
  const itens = bucket.itens.filter((item) => mesmoSetor(item.setor, filtro.setor));
  const investimento = itens.reduce((soma, item) => soma + (parseMoeda(item.valorSubstituicao) ?? 0), 0);
  return { ...bucket, itens, quantidade: itens.length, investimento };
}

export function visaoCiclo(
  ciclo: SalaSnapshot["ciclo"],
  filtro: FiltroCiclo,
  opts?: { aplicarAno?: boolean },
) {
  const aplicarAno = Boolean(opts?.aplicarAno);
  const previsaoEol = ciclo.previsaoEol.map((bucket) => bucketFiltrado(bucket, filtro, aplicarAno));
  const previsaoEos = ciclo.previsaoEos.map((bucket) => bucketFiltrado(bucket, filtro, aplicarAno));
  const fimDeVida = filtro.setor
    ? ciclo.fimDeVida.filter((item) => item.setor && mesmoSetor(item.setor, filtro.setor))
    : ciclo.fimDeVida;
  const vencem10Anos = filtro.setor || (aplicarAno && filtro.ano)
    ? previsaoEol.reduce((soma, bucket) => soma + bucket.quantidade, 0)
    : ciclo.vencem10Anos;
  const vencem5Anos = filtro.setor || (aplicarAno && filtro.ano)
    ? previsaoEol.slice(0, 5).reduce((soma, bucket) => soma + bucket.quantidade, 0)
    : ciclo.vencem5Anos;
  const vencemEos10Anos = filtro.setor || (aplicarAno && filtro.ano)
    ? previsaoEos.reduce((soma, bucket) => soma + bucket.quantidade, 0)
    : ciclo.vencemEos10Anos;
  const valorFim = fimDeVida.reduce((soma, item) => soma + (parseMoeda(item.valorSubstituicao) ?? 0), 0);
  return {
    previsaoEol,
    previsaoEos,
    fimDeVida,
    vencem10Anos,
    vencem5Anos,
    vencemEos10Anos,
    quantidadeFimDeVida: filtro.setor ? fimDeVida.length : ciclo.quantidadeFimDeVida,
    valorSubstituicaoFimDeVida: filtro.setor
      ? valorFim > 0
        ? formatoMoedaCurto(valorFim)
        : "—"
      : ciclo.valorSubstituicaoFimDeVida,
  };
}

function linhaDeItem(
  origem: "EOL" | "EOS",
  ano: string,
  item: CicloPrevisaoAno["itens"][number],
): LinhaEquipamentoCiclo {
  const substituivel = item.substituivel === true;
  return {
    origem,
    ano,
    tag: item.tag,
    equipamento: item.equipamento,
    setor: item.setor,
    data: item.data,
    valor: item.valorSubstituicao,
    substituivel,
    os3Anos: substituivel ? (item.os3Anos ?? null) : null,
  };
}

export function montarDocumentoCiclo(entrada: {
  ciclo: SalaSnapshot["ciclo"];
  filtro: FiltroCiclo;
  agora: Date;
  usuario: string;
  titular: string | null;
}): DocumentoCiclo {
  const painel = visaoCiclo(entrada.ciclo, entrada.filtro, { aplicarAno: false });
  const detalhe = visaoCiclo(entrada.ciclo, entrada.filtro, { aplicarAno: true });
  const equipamentos: LinhaEquipamentoCiclo[] = [];
  for (const bucket of detalhe.previsaoEol) {
    for (const item of bucket.itens) equipamentos.push(linhaDeItem("EOL", bucket.ano, item));
  }
  for (const bucket of detalhe.previsaoEos) {
    for (const item of bucket.itens) equipamentos.push(linhaDeItem("EOS", bucket.ano, item));
  }
  equipamentos.sort(
    (a, b) =>
      a.setor.localeCompare(b.setor, "pt-BR") ||
      a.ano.localeCompare(b.ano) ||
      a.origem.localeCompare(b.origem) ||
      a.equipamento.localeCompare(b.equipamento, "pt-BR") ||
      a.tag.localeCompare(b.tag),
  );
  const substituiveis = equipamentos.filter((item) => item.substituivel).length;
  return {
    titulo: "Ciclo de vida",
    setorRotulo: entrada.filtro.setor || "Todos",
    anoRotulo: entrada.filtro.ano || "Todos",
    geradoEm: formatarGeracao(entrada.agora),
    usuario: entrada.usuario.trim() || "sessão",
    janelaOsMeses: entrada.ciclo.janelaOsMeses ?? 24,
    titular: entrada.titular,
    resumo: {
      valorParque: entrada.ciclo.valorSubstituicaoParque,
      emCiclo: entrada.ciclo.emCiclo,
      eolHorizonte: painel.vencem10Anos,
      eosHorizonte: painel.vencemEos10Anos,
      fimDeServico: painel.quantidadeFimDeVida,
      equipamentos: equipamentos.length,
      substituiveis,
    },
    eol: painel.previsaoEol,
    eos: painel.previsaoEos,
    fimDeVida: painel.fimDeVida,
    histograma: entrada.ciclo.histograma,
    valorParqueNumero: entrada.ciclo.valorSubstituicaoParqueNumero,
    equipamentos,
    grupos: agruparPorSetor(equipamentos),
  };
}

export function agruparPorSetor(linhas: readonly LinhaEquipamentoCiclo[]): GrupoSetorCiclo[] {
  const mapa = new Map<string, GrupoSetorCiclo>();
  for (const linha of linhas) {
    const nome = linha.setor && linha.setor !== "—" ? linha.setor : "Sem setor";
    const chave = semAcento(nome);
    let grupo = mapa.get(chave);
    if (!grupo) {
      grupo = {
        setor: nome,
        linhas: [],
        subtotal: {
          equipamentos: 0,
          substituiveis: 0,
          valor: 0,
          os: { total: 0, corretivas: 0, preventivas: 0, calibracoes: 0, segurancaEletrica: 0 },
          semHistorico: 0,
        },
      };
      mapa.set(chave, grupo);
    }
    grupo.linhas.push(linha);
    const sub = grupo.subtotal;
    sub.equipamentos += 1;
    sub.valor += parseMoeda(linha.valor) ?? 0;
    if (linha.substituivel) {
      sub.substituiveis += 1;
      if (linha.os3Anos) {
        sub.os.total += linha.os3Anos.total;
        sub.os.corretivas += linha.os3Anos.corretivas;
        sub.os.preventivas += linha.os3Anos.preventivas;
        sub.os.calibracoes += linha.os3Anos.calibracoes;
        sub.os.segurancaEletrica += linha.os3Anos.segurancaEletrica;
      } else sub.semHistorico += 1;
    }
  }
  const grupos = [...mapa.values()];
  const semSetor = (g: GrupoSetorCiclo) => (g.setor === "Sem setor" ? 1 : 0);
  grupos.sort((a, b) => semSetor(a) - semSetor(b) || a.setor.localeCompare(b.setor, "pt-BR"));
  return grupos;
}
