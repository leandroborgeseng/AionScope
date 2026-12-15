import { differenceInCalendarDays, format } from "date-fns";
import { parsePbiDate } from "@/lib/pbi/dates";
import { isOficinaManutencaoHospitalar, normalizeOficina } from "@/lib/pbi/oficina-ec";
import type { OsAnaliticoItem } from "@/lib/pbi/types";

/**
 * Prazo em dias de calendário (America/São Paulo, pela data de Abertura).
 * A OS está atrasada quando a idade passa deste número: Alta no 3º dia, etc.
 */
export const ATRASO_DIAS_POR_PRIORIDADE = {
  alta: 2,
  media: 7,
  normal: 15,
  baixa: 30,
} as const;

export type FaixaPrioridadeMh = keyof typeof ATRASO_DIAS_POR_PRIORIDADE | "indefinida";

export const MH_TOP = 10;
export const MH_TECNICOS_POR_PAGINA = 4;
export const MH_OFICINAS_POR_PAGINA = 8;

export const AVISO_FONTE_MH =
  "As OS do Effort não puderam ser carregadas agora. A tela continua no ar e tenta de novo sozinha.";

export const FAIXAS_IDADE_MH = [
  { id: "0-7", label: "0–7 dias", min: 0, max: 7 },
  { id: "8-15", label: "8–15 dias", min: 8, max: 15 },
  { id: "16-30", label: "16–30 dias", min: 16, max: 30 },
  { id: "31-60", label: "31–60 dias", min: 31, max: 60 },
  { id: "60+", label: ">60 dias", min: 61, max: Number.POSITIVE_INFINITY },
] as const;

export type OsMhFonte = Pick<
  OsAnaliticoItem,
  "OS" | "Oficina" | "Setor" | "Prioridade" | "TecnicoResolvedor" | "Abertura" | "SituacaoDaOS"
> &
  Partial<
    Pick<
      OsAnaliticoItem,
      | "DataDoAtendimento"
      | "DataDaSolucao"
      | "Fechamento"
      | "Pendencia"
      | "PendenciaAberta"
      | "PendenciaAbertaEm"
      | "Ocorrencia"
      | "Servico"
      | "Equipamento"
      | "ObservacaoDaOS"
      | "Tipo"
      | "TipoDeManutencao"
      | "Tag"
      | "PlanoDeManutencao"
      | "Responsavel"
      | "Modelo"
      | "Fabricante"
      | "Causa"
      | "ObservacaoDaPendencia"
      | "ComplexidadeDaOS"
      | "CentroDeCusto"
      | "Empresa"
      | "Requisitante"
      | "Status"
      | "SLAAtendimento"
    >
  >;

export type LinhaOsMh = {
  os: string;
  oficina: string;
  setor: string;
  prioridade: string;
  faixa: FaixaPrioridadeMh;
  tecnico: string;
  abertura: string;
  situacao: string;
  idadeDias: number;
  prazoDias: number;
  atrasoDias: number;
  atrasada: boolean;
};

export type TecnicoMh = {
  tecnico: string;
  abertas: number;
  atrasadas: number;
  maisAntigaDias: number | null;
};

export const ORDEM_PRIORIDADE_MH: FaixaPrioridadeMh[] = ["alta", "media", "normal", "baixa", "indefinida"];

export type FaixaIdadeMh = {
  id: (typeof FAIXAS_IDADE_MH)[number]["id"];
  label: string;
  total: number;
  partes: Array<{ faixa: FaixaPrioridadeMh; total: number }>;
};

export type OficinaChipMh = {
  nome: string;
  abertas: number;
};

export type PainelManutencaoHospitalar = {
  oficinaSelecionada: string | null;
  oficinaAusente: boolean;
  oficinas: OficinaChipMh[];
  kpis: {
    abertas: number;
    atrasadas: number;
    altaAtrasadas: number;
    idadeMediaDias: number | null;
    maisAntiga: {
      os: string;
      idadeDias: number;
      oficina: string;
      setor: string;
      prioridade: string;
    } | null;
  };
  tecnicos: TecnicoMh[];
  altaAtrasadas: LinhaOsMh[];
  altaAtrasadasTotal: number;
    normais: LinhaOsMh[];
    normaisTotal: number;
    maisAntigas: LinhaOsMh[];
    faixas: FaixaIdadeMh[];
  semData: number;
};

const ROTULO_FAIXA: Record<FaixaPrioridadeMh, string> = {
  alta: "Alta",
  media: "Média",
  normal: "Normal",
  baixa: "Baixa",
  indefinida: "Sem faixa",
};

export function rotuloFaixaPrioridade(faixa: FaixaPrioridadeMh) {
  return ROTULO_FAIXA[faixa];
}

function normalizar(value: string | null | undefined) {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleUpperCase("pt-BR")
    .trim();
}

function temTermo(valor: string, termo: string) {
  return new RegExp(`(?:^|[^A-Z0-9])${termo}(?:[^A-Z0-9]|$)`).test(valor);
}

/**
 * Aberta pela SituacaoDaOS. Fechada, cancelada, encerrada e concluída ficam de fora.
 * Pendente, em andamento e aguardando continuam abertas.
 */
export function isOsAbertaPorSituacao(situacao: string | null | undefined) {
  const v = normalizar(situacao);
  if (!v) return false;
  if (v.includes("CANCEL") || v.includes("FECHAD") || v.includes("ENCERR") || v.includes("CONCLU")) return false;
  return v.includes("ABERT") || v.includes("PENDENT") || v.includes("ANDAMENTO") || v.includes("AGUARD");
}

/**
 * Alta inclui ALTA e ALTO. Sem palavra reconhecida fica indefinida:
 * o atraso usa o prazo da Normal, mas a OS não entra no top 10 de normal nem no de alta.
 */
export function classificarPrioridade(prioridade: string | null | undefined): FaixaPrioridadeMh {
  const v = normalizar(prioridade);
  if (!v) return "indefinida";
  if (temTermo(v, "ALTA") || temTermo(v, "ALTO") || temTermo(v, "URGENTE")) return "alta";
  if (temTermo(v, "MEDIA")) return "media";
  if (temTermo(v, "NORMAL")) return "normal";
  if (temTermo(v, "BAIXA")) return "baixa";
  return "indefinida";
}

export function prazoDiasPrioridade(faixa: FaixaPrioridadeMh) {
  if (faixa === "indefinida") return ATRASO_DIAS_POR_PRIORIDADE.normal;
  return ATRASO_DIAS_POR_PRIORIDADE[faixa];
}

function texto(value: string | null | undefined, vazio: string) {
  const v = (value ?? "").trim();
  return v || vazio;
}

function compararOs(a: string, b: string) {
  return a.localeCompare(b, "pt-BR", { numeric: true });
}

function porMaiorAtraso(a: LinhaOsMh, b: LinhaOsMh) {
  if (b.atrasoDias !== a.atrasoDias) return b.atrasoDias - a.atrasoDias;
  if (b.idadeDias !== a.idadeDias) return b.idadeDias - a.idadeDias;
  return compararOs(a.os, b.os);
}

function porMaisAntiga(a: LinhaOsMh, b: LinhaOsMh) {
  if (b.idadeDias !== a.idadeDias) return b.idadeDias - a.idadeDias;
  return compararOs(a.os, b.os);
}

function linhaDe(os: OsMhFonte, agora: Date): { linha: LinhaOsMh | null; semData: boolean } {
  const abertura = parsePbiDate(os.Abertura);
  if (!abertura) return { linha: null, semData: true };
  const idadeDias = Math.max(0, differenceInCalendarDays(agora, abertura));
  const faixa = classificarPrioridade(os.Prioridade);
  const prazoDias = prazoDiasPrioridade(faixa);
  const atrasoDias = Math.max(0, idadeDias - prazoDias);
  return {
    semData: false,
    linha: {
      os: texto(os.OS, "—"),
      oficina: texto(os.Oficina, "Sem oficina"),
      setor: texto(os.Setor, "Sem setor"),
      prioridade: texto(os.Prioridade, "Sem prioridade"),
      faixa,
      tecnico: texto(os.TecnicoResolvedor, "Sem técnico"),
      abertura: format(abertura, "dd/MM/yy"),
      situacao: texto(os.SituacaoDaOS, "—"),
      idadeDias,
      prazoDias,
      atrasoDias,
      atrasada: idadeDias > prazoDias,
    },
  };
}

function nomeOficina(os: OsMhFonte) {
  return texto(os.Oficina, "Sem oficina");
}

/** Contagem de OS abertas por oficina predial, antes do filtro `?oficina=`. */
export function listarChipsOficinas(itens: OsMhFonte[]): OficinaChipMh[] {
  const vistas = new Map<string, OficinaChipMh>();
  for (const os of itens) {
    if (!isOficinaManutencaoHospitalar(os.Oficina) || !isOsAbertaPorSituacao(os.SituacaoDaOS)) continue;
    const nome = nomeOficina(os);
    const chave = normalizeOficina(nome);
    if (!chave) continue;
    const atual = vistas.get(chave) ?? { nome, abertas: 0 };
    atual.abertas += 1;
    vistas.set(chave, atual);
  }
  return [...vistas.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export function montarPainelManutencaoHospitalar(
  itens: OsMhFonte[],
  agora: Date,
  oficinaQuery?: string | null,
): PainelManutencaoHospitalar {
  const oficinas = listarChipsOficinas(itens);
  const vistas = new Map(oficinas.map((oficina) => [normalizeOficina(oficina.nome), oficina]));
  const prediais = itens.filter(
    (os) => isOficinaManutencaoHospitalar(os.Oficina) && isOsAbertaPorSituacao(os.SituacaoDaOS),
  );

  const bruto = (oficinaQuery ?? "").trim().slice(0, 120);
  const alvo = normalizeOficina(bruto);
  let oficinaSelecionada: string | null = null;
  let oficinaAusente = false;
  let base = prediais;
  if (alvo) {
    const nome = vistas.get(alvo)?.nome ?? null;
    if (!nome) {
      oficinaAusente = true;
      oficinaSelecionada = bruto;
      base = [];
    } else {
      oficinaSelecionada = nome;
      base = prediais.filter((os) => normalizeOficina(nomeOficina(os)) === alvo);
    }
  }

  const linhas: LinhaOsMh[] = [];
  let semData = 0;
  for (const os of base) {
    const montada = linhaDe(os, agora);
    if (montada.semData) semData += 1;
    if (montada.linha) linhas.push(montada.linha);
  }

  const idades = linhas.map((linha) => linha.idadeDias);
  const idadeMediaDias = idades.length
    ? Math.round((idades.reduce((soma, idade) => soma + idade, 0) / idades.length) * 10) / 10
    : null;
  const maisAntigaLinha = [...linhas].sort(porMaisAntiga)[0] ?? null;
  const alta = linhas.filter((linha) => linha.faixa === "alta" && linha.atrasada).sort(porMaiorAtraso);
  const normais = linhas.filter((linha) => linha.faixa === "normal").sort(porMaisAntiga);
  const maisAntigas = [...linhas].sort(porMaisAntiga).slice(0, MH_TOP);

  const porTecnico = new Map<string, TecnicoMh>();
  for (const linha of linhas) {
    const atual = porTecnico.get(linha.tecnico) ?? {
      tecnico: linha.tecnico,
      abertas: 0,
      atrasadas: 0,
      maisAntigaDias: null,
    };
    atual.abertas += 1;
    if (linha.atrasada) atual.atrasadas += 1;
    if (atual.maisAntigaDias == null || linha.idadeDias > atual.maisAntigaDias) {
      atual.maisAntigaDias = linha.idadeDias;
    }
    porTecnico.set(linha.tecnico, atual);
  }
  const tecnicos = [...porTecnico.values()].sort((a, b) => {
    if (b.abertas !== a.abertas) return b.abertas - a.abertas;
    if (b.atrasadas !== a.atrasadas) return b.atrasadas - a.atrasadas;
    if ((b.maisAntigaDias ?? -1) !== (a.maisAntigaDias ?? -1)) return (b.maisAntigaDias ?? -1) - (a.maisAntigaDias ?? -1);
    return a.tecnico.localeCompare(b.tecnico, "pt-BR");
  });

  const faixas = FAIXAS_IDADE_MH.map((faixa) => {
    const dentro = linhas.filter((linha) => linha.idadeDias >= faixa.min && linha.idadeDias <= faixa.max);
    return {
      id: faixa.id,
      label: faixa.label,
      total: dentro.length,
      partes: ORDEM_PRIORIDADE_MH.map((prioridade) => ({
        faixa: prioridade,
        total: dentro.filter((linha) => linha.faixa === prioridade).length,
      })),
    };
  });

  return {
    oficinaSelecionada,
    oficinaAusente,
    oficinas,
    kpis: {
      abertas: linhas.length + semData,
      atrasadas: linhas.filter((linha) => linha.atrasada).length,
      altaAtrasadas: alta.length,
      idadeMediaDias,
      maisAntiga: maisAntigaLinha
        ? {
            os: maisAntigaLinha.os,
            idadeDias: maisAntigaLinha.idadeDias,
            oficina: maisAntigaLinha.oficina,
            setor: maisAntigaLinha.setor,
            prioridade: maisAntigaLinha.prioridade,
          }
        : null,
    },
    tecnicos,
    altaAtrasadas: alta.slice(0, MH_TOP),
    altaAtrasadasTotal: alta.length,
    normais: normais.slice(0, MH_TOP),
    normaisTotal: normais.length,
    maisAntigas,
    faixas,
    semData,
  };
}
