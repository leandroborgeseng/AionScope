import { addDays, differenceInCalendarDays, format, startOfWeek } from "date-fns";
import { parsePbiDate } from "@/lib/pbi/dates";
import { isOficinaManutencaoHospitalar, normalizeOficina } from "@/lib/pbi/oficina-ec";
import type { CronogramaItem } from "@/lib/pbi/types";
import {
  FAIXAS_IDADE_MH,
  MH_TOP,
  classificarPrioridade,
  isOsAbertaPorSituacao,
  prazoDiasPrioridade,
  type OsMhFonte,
} from "./agregar";
import { SEMANAS_BACKLOG, ehAguardandoMaterial, ehPreventivaPredial } from "./indicadores";
import { aberturaNoPeriodoMh, lerPeriodoMh } from "./periodo";

export type ColunaDrillMh =
  | "os"
  | "abertura"
  | "dias"
  | "oficina"
  | "setor"
  | "prioridade"
  | "tecnico"
  | "situacao"
  | "descricao";

export type OrdemDrillMh = { coluna: ColunaDrillMh; direcao: "asc" | "desc" };

export type CampoDrillMh = { rotulo: string; valor: string };

export type LinhaDrillMh = {
  os: string;
  abertura: string;
  aberturaMs: number;
  /** null quando a OS aberta não tem data de abertura. */
  dias: number | null;
  diasTexto: string;
  oficina: string;
  setor: string;
  prioridade: string;
  tecnico: string;
  situacao: string;
  descricao: string;
  campos: CampoDrillMh[];
  chaves: string[];
};

const ROTULOS: Array<[keyof OsMhFonte | string, string]> = [
  ["OS", "OS"],
  ["Empresa", "Empresa"],
  ["Oficina", "Oficina"],
  ["Setor", "Setor"],
  ["CentroDeCusto", "Centro de custo"],
  ["Prioridade", "Prioridade"],
  ["SituacaoDaOS", "Situação"],
  ["Status", "Status"],
  ["ComplexidadeDaOS", "Complexidade"],
  ["Tipo", "Tipo"],
  ["TipoDeManutencao", "Tipo de manutenção"],
  ["PlanoDeManutencao", "Plano"],
  ["Tag", "Tag"],
  ["Equipamento", "Equipamento"],
  ["Modelo", "Modelo"],
  ["Fabricante", "Fabricante"],
  ["TecnicoResolvedor", "Técnico"],
  ["Responsavel", "Responsável"],
  ["Requisitante", "Requisitante"],
  ["Abertura", "Abertura"],
  ["DataDoAtendimento", "Data do atendimento"],
  ["DataDaSolucao", "Data da solução"],
  ["Fechamento", "Fechamento"],
  ["SLAAtendimento", "SLA de atendimento"],
  ["Ocorrencia", "Ocorrência"],
  ["Causa", "Causa"],
  ["Servico", "Serviço"],
  ["Pendencia", "Pendência"],
  ["PendenciaAberta", "Pendência aberta"],
  ["PendenciaAbertaEm", "Pendência aberta em"],
  ["ObservacaoDaPendencia", "Observação da pendência"],
  ["ObservacaoDaOS", "Observação"],
];

export function chaveFaixa(id: string, prioridade?: string) {
  return prioridade ? `faixa:${id}:${prioridade}` : `faixa:${id}`;
}

export function chaveTecnico(nome: string) {
  return `tecnico:${normalizar(nome)}`;
}

export function chaveTempo(oficina: string, metrica?: "atendimento" | "conclusao") {
  const base = `tempo:${normalizeOficina(oficina)}`;
  return metrica ? `${base}:${metrica}` : base;
}

export function chaveCalor(setor: string, oficina: string) {
  return `calor:${normalizeOficina(setor)}|${normalizeOficina(oficina)}`;
}

export function chaveSemana(inicio: string, parte: "entradas" | "saidas" | "backlog") {
  return `semana:${inicio}:${parte}`;
}

export function chavePreventiva(equipamento: string, setor: string) {
  return `prev:${normalizar(equipamento)}|${normalizar(setor)}`;
}

export function chaveMaterial(os: string) {
  return `material:${os}`;
}

function normalizar(value: string | null | undefined) {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleUpperCase("pt-BR")
    .trim();
}

function texto(value: string | number | null | undefined, vazio = "") {
  const v = value == null ? "" : String(value).trim();
  return v || vazio;
}

function cancelada(situacao: string | null | undefined) {
  return normalizar(situacao).includes("CANCEL");
}

function fechamentoDe(os: OsMhFonte) {
  return parsePbiDate(os.Fechamento) || parsePbiDate(os.DataDaSolucao);
}

function resumo(os: OsMhFonte) {
  const bruto = [os.Ocorrencia, os.Servico, os.Equipamento, os.PendenciaAberta, os.ObservacaoDaOS]
    .map((item) => texto(item))
    .find(Boolean);
  if (!bruto) return "Sem descrição";
  return bruto.length > 90 ? `${bruto.slice(0, 87)}…` : bruto;
}

function camposDe(os: OsMhFonte): CampoDrillMh[] {
  const registro = os as unknown as Record<string, string | number | null | undefined>;
  const campos: CampoDrillMh[] = [];
  for (const [chave, rotulo] of ROTULOS) {
    const valor = texto(registro[chave]);
    if (!valor) continue;
    campos.push({ rotulo, valor });
  }
  return campos;
}

function entrou(chaves: string[], chave: string) {
  chaves.push(chave);
}

function casaPreventiva(os: OsMhFonte, equipamento: string, setor: string) {
  if (normalizar(os.Setor) !== normalizar(setor)) return false;
  const blob = normalizar(`${os.Equipamento ?? ""} ${os.Ocorrencia ?? ""} ${os.PlanoDeManutencao ?? ""} ${os.TipoDeManutencao ?? ""} ${os.Tipo ?? ""}`);
  const eq = normalizar(equipamento);
  if (eq && blob.includes(eq)) return true;
  return blob.includes("PREVENTIV");
}

/**
 * Linhas de drill das OS prediais já carregadas. O filtro `?oficina=` entra nas
 * chaves dos blocos que dependem de oficina. Tempo médio e mapa usam a mesma
 * janela `?periodo=` do bloco. Preventiva continua no hospital inteiro.
 */
export function montarLinhasDrill(
  itens: OsMhFonte[],
  cronograma: CronogramaItem[] | null,
  agora: Date,
  oficinaQuery?: string | null,
  periodoQuery?: string | number | null,
): LinhaDrillMh[] {
  const prediais = itens.filter((os) => isOficinaManutencaoHospitalar(os.Oficina) && !cancelada(os.SituacaoDaOS));
  const alvo = normalizeOficina((oficinaQuery ?? "").trim().slice(0, 120));
  const existeAlvo = !alvo || prediais.some((os) => normalizeOficina(os.Oficina) === alvo);
  const noRecorte = (os: OsMhFonte) => !alvo || (existeAlvo && normalizeOficina(os.Oficina) === alvo);

  const abertas = prediais.filter((os) => isOsAbertaPorSituacao(os.SituacaoDaOS) && noRecorte(os));
  const datadas = abertas
    .map((os) => ({ os, abertura: parsePbiDate(os.Abertura) }))
    .filter((item): item is { os: OsMhFonte; abertura: Date } => item.abertura != null)
    .map((item) => {
      const idade = Math.max(0, differenceInCalendarDays(agora, item.abertura));
      const faixa = classificarPrioridade(item.os.Prioridade);
      const prazo = prazoDiasPrioridade(faixa);
      return { ...item, idade, faixa, prazo, atrasada: idade > prazo, atraso: Math.max(0, idade - prazo) };
    });
  const maisAntiga = [...datadas].sort((a, b) => b.idade - a.idade || texto(a.os.OS).localeCompare(texto(b.os.OS), "pt-BR", { numeric: true }))[0];
  const maisAntigas = [...datadas]
    .sort((a, b) => b.idade - a.idade || texto(a.os.OS).localeCompare(texto(b.os.OS), "pt-BR", { numeric: true }))
    .slice(0, MH_TOP)
    .map((item) => texto(item.os.OS));

  const periodo = lerPeriodoMh(periodoQuery);
  const fimDesta = startOfWeek(agora, { weekStartsOn: 1 });
  const semanas = Array.from({ length: SEMANAS_BACKLOG }, (_, indice) => {
    const i = SEMANAS_BACKLOG - 1 - indice;
    const inicio = addDays(fimDesta, -7 * i);
    const fim = addDays(inicio, 7);
    return { inicio, fim, iso: format(inicio, "yyyy-MM-dd") };
  });

  const preventivas = (cronograma ?? []).filter(ehPreventivaPredial);

  return prediais.map((os) => {
    const aberturaData = parsePbiDate(os.Abertura);
    const fim = fechamentoDe(os);
    const aberta = isOsAbertaPorSituacao(os.SituacaoDaOS);
    const noFiltro = noRecorte(os);
    const idade = aberturaData ? Math.max(0, differenceInCalendarDays(agora, aberturaData)) : null;
    const faixa = classificarPrioridade(os.Prioridade);
    const prazo = prazoDiasPrioridade(faixa);
    const atrasada = aberta && idade != null && idade > prazo;
    const atraso = idade == null ? 0 : Math.max(0, idade - prazo);
    const diasFechada = aberturaData && fim ? Math.max(0, differenceInCalendarDays(fim, aberturaData)) : null;
    const dias = atrasada ? atraso : aberta ? idade : diasFechada;
    const diasTexto = dias == null ? "—" : atrasada ? `${dias}d atraso` : aberta ? `${dias}d aberto` : `${dias}d`;
    const chaves: string[] = [];
    const osNum = texto(os.OS, "—");
    const oficina = texto(os.Oficina, "Sem oficina");
    const setor = texto(os.Setor, "Sem setor");

    if (noFiltro && aberta) {
      entrou(chaves, "abertas");
      entrou(chaves, chaveTecnico(texto(os.TecnicoResolvedor, "Sem técnico")));
      if (idade != null) {
        entrou(chaves, "com-data");
        if (atrasada) entrou(chaves, "atrasadas");
        if (faixa === "alta" && atrasada) entrou(chaves, "alta-todas");
        if (faixa === "normal") entrou(chaves, "normais");
        if (maisAntiga && texto(maisAntiga.os.OS) === osNum) entrou(chaves, "mais-antiga");
        if (maisAntigas.includes(osNum)) entrou(chaves, "mais-antigas");
        const banda = FAIXAS_IDADE_MH.find((item) => idade >= item.min && idade <= item.max);
        if (banda) {
          entrou(chaves, chaveFaixa(banda.id));
          entrou(chaves, chaveFaixa(banda.id, faixa));
        }
      }
    }

    if (noFiltro && aberturaNoPeriodoMh(os.Abertura, agora, periodo)) {
      entrou(chaves, chaveTempo(oficina));
      if (aberturaData && parsePbiDate(os.DataDoAtendimento)) entrou(chaves, chaveTempo(oficina, "atendimento"));
      if (aberturaData && fim) entrou(chaves, chaveTempo(oficina, "conclusao"));
      entrou(chaves, chaveCalor(setor, oficina));
    }

    if (noFiltro) {
      if (ehAguardandoMaterial(os)) {
        entrou(chaves, "materiais");
        entrou(chaves, chaveMaterial(osNum));
      }
      if (aberturaData) {
        for (const semana of semanas) {
          if (aberturaData >= semana.inicio && aberturaData < semana.fim) entrou(chaves, chaveSemana(semana.iso, "entradas"));
          if (fim && fim >= semana.inicio && fim < semana.fim) entrou(chaves, chaveSemana(semana.iso, "saidas"));
          if (aberturaData < semana.fim && (!fim || fim >= semana.fim)) entrou(chaves, chaveSemana(semana.iso, "backlog"));
        }
      }
    }

    for (const preventiva of preventivas) {
      if (casaPreventiva(os, texto(preventiva.Equipamento), texto(preventiva.Setor, "Sem setor"))) {
        entrou(chaves, chavePreventiva(texto(preventiva.Equipamento, "Sem equipamento"), texto(preventiva.Setor, "Sem setor")));
      }
    }

    return {
      os: osNum,
      abertura: aberturaData ? format(aberturaData, "dd/MM/yy") : "—",
      aberturaMs: aberturaData ? aberturaData.getTime() : 0,
      dias,
      diasTexto,
      oficina,
      setor,
      prioridade: texto(os.Prioridade, "Sem prioridade"),
      tecnico: texto(os.TecnicoResolvedor, "Sem técnico"),
      situacao: texto(os.SituacaoDaOS, "—"),
      descricao: resumo(os),
      campos: camposDe(os),
      chaves,
    };
  });
}

/** OS que entram na chave clicada. A ordem padrão é a da abertura, mais antiga primeiro. */
export function filtrarDrillMh(linhas: LinhaDrillMh[], chave: string): LinhaDrillMh[] {
  return linhas
    .filter((linha) => linha.chaves.includes(chave))
    .sort((a, b) => a.aberturaMs - b.aberturaMs || a.os.localeCompare(b.os, "pt-BR", { numeric: true }));
}

function valorColuna(linha: LinhaDrillMh, coluna: ColunaDrillMh) {
  if (coluna === "dias") return linha.dias;
  if (coluna === "abertura") return linha.aberturaMs;
  return linha[coluna];
}

/** Busca sem acento e ordenação da lista do modal. */
export function aplicarListaDrill(linhas: LinhaDrillMh[], busca: string, ordem: OrdemDrillMh): LinhaDrillMh[] {
  const termo = normalizar(busca);
  const filtradas = termo
    ? linhas.filter((linha) =>
        normalizar([linha.os, linha.abertura, linha.diasTexto, linha.oficina, linha.setor, linha.prioridade, linha.tecnico, linha.situacao, linha.descricao].join(" ")).includes(termo),
      )
    : linhas;
  const fator = ordem.direcao === "asc" ? 1 : -1;
  return [...filtradas].sort((a, b) => {
    const va = valorColuna(a, ordem.coluna);
    const vb = valorColuna(b, ordem.coluna);
    if (typeof va === "number" && typeof vb === "number") {
      if (va !== vb) return (va - vb) * fator;
    } else {
      const cmp = String(va ?? "").localeCompare(String(vb ?? ""), "pt-BR", { numeric: true, sensitivity: "base" });
      if (cmp !== 0) return cmp * fator;
    }
    return a.os.localeCompare(b.os, "pt-BR", { numeric: true });
  });
}
