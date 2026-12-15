import type { ContagemOs3Anos } from "./ciclo-os";
import type { OsDetalheSnapshot } from "./os-detalhe";

export type { OsDetalheSnapshot };

export type TelaSala =
  | "agora"
  | "fluxo"
  | "envelhecimento"
  | "compras"
  | "programadas"
  | "ciclo-de-vida"
  | "evolucao"
  | "indicadores"
  | "treinamentos";

export const TELAS_SALA: Array<{ id: TelaSala; label: string; rotulo: string; titulo: string }> = [
  { id: "agora", label: "Agora", rotulo: "SITUAÇÃO OPERACIONAL", titulo: "Agora" },
  { id: "fluxo", label: "Fluxo OS", rotulo: "P01 · CORRETIVA", titulo: "Fluxo da OS" },
  { id: "envelhecimento", label: "Envelhecimento", rotulo: "OS ABERTAS", titulo: "Envelhecimento" },
  { id: "compras", label: "Compras", rotulo: "OCs FORMAIS · ROBÔ E SALA", titulo: "Compras" },
  { id: "programadas", label: "Programadas", rotulo: "P02 · PLANO DO MÊS", titulo: "Programadas" },
  { id: "ciclo-de-vida", label: "Ciclo de vida", rotulo: "P03 · PARQUE", titulo: "Ciclo de vida" },
  { id: "evolucao", label: "Evolução", rotulo: "PARQUE E CHAMADOS", titulo: "Evolução histórica" },
  { id: "indicadores", label: "Indicadores", rotulo: "Indicadores do ano", titulo: "Indicadores" },
  { id: "treinamentos", label: "Treinamentos", rotulo: "BOMBAS B. BRAUN", titulo: "Treinamentos" },
];

/** Pílulas do cabeçalho da sala. Programadas e Indicadores continuam nas rotas e na rotação. */
export const TELAS_MENU_SALA = TELAS_SALA.filter(
  (item) => item.id !== "programadas" && item.id !== "indicadores",
);

export type FonteBloco = "api" | "manual" | "sem-dados";

/** Bucket anual EOL/EOS no horizonte de 10 anos (TV + relatório de investimentos). */
export type CicloPrevisaoAno = {
  ano: string;
  quantidade: number;
  /** Soma ValorDeSubstituicao dos equipamentos deste ano (número bruto BRL). */
  investimento: number;
  /** Equipamentos cujo EndOfLife ou EndOfService cai neste ano. */
  itens: Array<{
    tag: string;
    equipamento: string;
    setor: string;
    /** Data formatada dd/MM/yyyy (EOL ou EOS conforme o bucket). */
    data: string;
    valorSubstituicao: string;
    /** ValorDeSubstituicao > 0. Sem o campo, a tela trata como desconhecido. */
    substituivel?: boolean;
    /** null quando não é substituível ou o histórico de OS não veio. */
    os3Anos?: ContagemOs3Anos | null;
  }>;
};

/** Seleção de drill-down na TV (KPI/card → lista). Ver docs/sala/drill-down-tv.md. */
export type SalaDrillSelecao = {
  tela: TelaSala;
  /** Chave estável, ex.: agora.grave */
  id: string;
  /** Rótulo humano no chip, ex.: ATRASO GRAVE */
  titulo: string;
  /** Número clicado no gráfico/KPI (chip mostra "· N OS"; a lista do servidor deve bater). */
  contagem?: number;
};

export type Bloco = {
  id: string;
  fonte: FonteBloco;
  erro?: string;
};

export type LinhaFila = {
  os: string;
  equipamento: string;
  tag: string;
  setor: string;
  situacao: string;
  criticidade: string;
  parado: boolean;
  compra: boolean;
  idade: string;
};

/** Linha de OS no drawer de drill (reuso da fila). */
export type LinhaDrillOs = {
  os: string;
  equipamento: string;
  tag: string;
  setor: string;
  situacao?: string;
  criticidade?: string;
  etapa?: string;
  idade?: string;
  parado?: boolean;
  compra?: boolean;
};

  /** Linha de equipamento (ex.: parados) no overlay de drill. */
export type LinhaDrillEquip = {
  tag: string;
  equipamento: string;
  setor: string;
  tempo?: string;
  os?: string;
};

export type LinhaDrill = LinhaDrillOs | LinhaDrillEquip;

export type SalaSnapshot = {
  atualizadoEm: string;
  relogio: string;
  plantao: boolean;
  plantaoTexto: string;
  segundos: number;
  sequencia: TelaSala[];
  alertas: Array<{ os: string; motivo: string }>;
  blocos: Bloco[];
  /**
   * Listas para drill-down na TV (chave = SalaDrillSelecao.id).
   * Fase 1: agora.grave | agora.fora-do-prazo | agora.sem-primeiro | agora.parados
   */
  detalhes?: Partial<Record<string, LinhaDrill[]>>;
  /**
   * Detalhe operacional por número de OS (clique na fila / linha do drill).
   * Inclui OS abertas de demanda EC presentes no snapshot.
   */
  osDetalhes?: Record<string, OsDetalheSnapshot>;
  agora: {
    grave: number;
    foraDoPrazo: number;
    semPrimeiro: number;
    parados: number | null;
    /** Parque médico ativo (mesmo filtro de ciclo/indicadores: isEquipamentoMedico + Status ATIVO). */
    parque: number;
    /** % sobre o parque (1 casa). Na TV, <1% vira “n de parque” para não mostrar 0,3%. */
    gravePct: number | null;
    foraDoPrazoPct: number | null;
    semPrimeiroPct: number | null;
    paradosPct: number | null;
    proxyParada: string;
    plano: Array<{ tipo: string; faltam: number | null; percentual: number | null; executados?: number | null; previstos?: number | null }>;
    planoAviso: string;
    paradosMaisTempo: Array<{ nome: string; setor: string; tempo: string }>;
    fila: LinhaFila[];
    filaOcultas: number;
    hojeAbertas: number;
    hojeFechadas: number;
    semanaAbertas: number;
    semanaFechadas: number;
    primeiroNoPrazo30d: number | null;
    tpm30d: number | null;
    disponibilidadeCriticos: number | null;
  };
  fluxo: {
    entraramHoje: number;
    etapas: Array<{ etapa: string; quantidade: number; maisAntiga: string; exemplos: string[] }>;
    encerradasHoje: number;
    entraram: Array<{ hora: string; os: string; equipamento: string; setor: string; prioridade: string; situacao: string }>;
    entraramOcultas: number;
    equipeAviso: string;
  };
  envelhecimento: {
    faixas: Array<{ id: string; label: string; total: number; partes: Array<{ etapa: string; quantidade: number }> }>;
    maisAntigas: Array<{ os: string; equipamento: string; setor: string; idade: string; semMovimento: string; etapa: string }>;
    idadeMediaDias: number | null;
    aguardandoTerceiros: number;
    semMovimentoMais7: number | null;
    pendenciaSemMotivo: number;
    proxy: string;
  };
  compras: {
    aviso: string;
    /** Fonte principal da TV: ordens formais do robô. */
    fonte: "ordens_compra";
    configurado: boolean;
    aguardaResposta: number;
    aguardaRespostaMaisAntigo: number | null;
    aguardaEntrega: number;
    aguardaEntregaMaisAntiga: number | null;
    entreguesMes: number;
    mediaPedidoOrdem: number | null;
    mediaOrdemEntrega: number | null;
    mediaPontaAPonta: number | null;
    percentualComOs: number | null;
    semOs: number;
    totalOrdens: number;
    /** Pedidos legado (funil e-mail→SC) ainda abertos — só referência. */
    pedidosLegadoAbertos: number;
    pedidos: Array<{
      numeroOrdem: string;
      categoria: string;
      fornecedor: string;
      dataPedido: string;
      dataOrdem: string;
      valor: string;
      numeroOs: string;
      status: string;
      confianca: string;
      paradoDias: number;
      situacao: string;
    }>;
  };
  programadas: {
    aviso: string;
    proxy: string;
    cumprimento: number | null;
    previstos: number;
    executados: number;
    faltam: number;
    porTipo: Array<{
      tipo: string;
      previstos: number;
      executados: number;
      faltam: number;
      percentual: number | null;
    }>;
    pendentes: Array<{ tipo: string; equipamento: string; setor: string; tag: string }>;
    impedimentos: Array<{ tag: string; equipamento: string; motivo: string; novaData: string }>;
    /** Abertas × fechadas por oficina de plano no ano (mesmo cálculo do indicador; só contagens). */
    comparativo?: {
      ano: number;
      oficinas: Array<{ chave: string; rotulo: string }>;
      meses: Array<{
        chave: string;
        rotulo: string;
        porOficina: Array<{ chave: string; abertas: number; fechadas: number; pct: string }>;
        consolidado: { abertas: number; fechadas: number; pct: string };
      }>;
    };
  };
  ciclo: {
    /** Meses de OS contados nos substituíveis: 24 (API) até 36 (API + histórico guardado). */
    janelaOsMeses?: number;
    trilha: Array<{ etapa: string; quantidade: number | null }>;
    histograma: Array<{ faixa: string; emVida: number; alem: number }>;
    /**
     * Candidatos a fim de serviço (EndOfService): EOS vencido ou no horizonte
     * de 10 anos, ranqueados por fatores de risco (corretivas / custo).
     * Campos legados `fimDeVida*` mantêm o mesmo payload (rótulo UI = EOS).
     */
    fimDeVida: Array<{
      tag: string;
      equipamento: string;
      pontos: number;
      criterios: string;
      valorSubstituicao: string;
      setor?: string;
      substituivel?: boolean;
      os3Anos?: ContagemOs3Anos | null;
    }>;
    valorSubstituicaoFimDeVida: string;
    quantidadeFimDeVida: number;
    avisoDescontinuado: string;
    maisAntigos: Array<{ tag: string; equipamento: string; idade: string; fim: string }>;
    /** Ativos ainda dentro do EndOfLife (hoje < fim de vida). */
    emCiclo: number;
    /** Ativos cujo EndOfLife cai nos próximos 5 anos (ano corrente+1 … +5). */
    vencem5Anos: number;
    /** Ativos cujo EndOfLife cai no horizonte de 10 anos (ano corrente+1 … +10). */
    vencem10Anos: number;
    /** Ativos cujo EndOfService cai no horizonte de 10 anos (ano corrente+1 … +10). */
    vencemEos10Anos: number;
    /**
     * Soma ValorDeSubstituicao (fallback ValorDeAquisicao) de todo o parque
     * médico ativo — denominador do % nas barras EOL/EOS.
     */
    valorSubstituicaoParque: string;
    /** Mesmo valor em número bruto BRL (para % e tooltips). */
    valorSubstituicaoParqueNumero: number;
    /**
     * Quantidade por ano de fim de vida (EOL) no horizonte de 10 anos
     * (ano corrente + 1 até corrente + 10), com itens para drill TV.
     */
    previsaoEol: Array<CicloPrevisaoAno>;
    /**
     * Quantidade por ano de fim de serviço (EOS) no horizonte de 10 anos
     * (ano corrente + 1 até corrente + 10), com itens para drill TV.
     */
    previsaoEos: Array<CicloPrevisaoAno>;
  };
  indicadores: {
    meses: string[];
    cartoes: Array<{
      titulo: string;
      valor: string;
      detalhe: string;
      serie: Array<number | null>;
      fonte: FonteBloco;
    }>;
  };
  /** Legado: a tela Processos saiu (D-SD4). Bloco mantido para não quebrar consumidores do snapshot. */
  processos: {
    itens: Array<{ id: string; nome: string; quantidade: string; fonte: FonteBloco }>;
    foraDoHorario: number;
    melhorias: string;
    melhoriasLista: Array<{ item: string; status: string }>;
  };
};
