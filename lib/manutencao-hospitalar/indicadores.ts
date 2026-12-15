import { addDays, differenceInCalendarDays, format, startOfWeek } from "date-fns";
import { classeCronogramaBot, interpretarDataCronograma } from "@/lib/pbi/cronograma-datas";
import { parsePbiDate } from "@/lib/pbi/dates";
import { isTipoPredial } from "@/lib/pbi/indicadores-os";
import { isOficinaManutencaoHospitalar, normalizeOficina } from "@/lib/pbi/oficina-ec";
import type { CronogramaItem } from "@/lib/pbi/types";
import { isOsAbertaPorSituacao, type OsMhFonte } from "./agregar";
import { aberturaNoPeriodoMh, lerPeriodoMh, type PeriodoMh } from "./periodo";

/** Meta desenhada na barra de tempo médio. Horas corridas e dias de calendário. */
export const META_ATENDIMENTO_HORAS = 24;
export const META_CONCLUSAO_DIAS = 7;
/** Acima disto o 1º atendimento aparece em dias, não em horas. */
export const ATENDIMENTO_EM_DIAS_ACIMA_DE_HORAS = 48;

export function rotuloAtendimento(horas: number | null) {
  if (horas == null) return "—";
  if (horas > ATENDIMENTO_EM_DIAS_ACIMA_DE_HORAS) {
    return `${(horas / 24).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}d`;
  }
  return `${horas.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}h`;
}

export function rotuloConclusao(dias: number | null) {
  if (dias == null) return "—";
  return `${dias.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}d`;
}

export const SEMANAS_BACKLOG = 12;
export const PREVENTIVA_VENCE_EM_DIAS = 30;
export const SETORES_CALOR = 8;

const TERMOS_MATERIAL = ["MATERIAL", "PECA", "COMPRA", "INSUMO", "SUPRIMENTO"] as const;

export type TempoOficinaMh = {
  oficina: string;
  atendimentoHoras: number | null;
  amostrasAtendimento: number;
  conclusaoDias: number | null;
  amostrasConclusao: number;
};

export type MaterialMh = {
  os: string;
  oficina: string;
  setor: string;
  texto: string;
  dias: number;
};

export type SemanaBacklogMh = {
  inicio: string;
  rotulo: string;
  entradas: number;
  saidas: number;
  backlog: number;
};

export type CalorMh = {
  setores: string[];
  oficinas: string[];
  /** valores[setor][oficina] */
  valores: number[][];
  maximo: number;
};

export type PreventivaMh = {
  equipamento: string;
  setor: string;
  plano: string;
  proxima: string;
  dias: number;
};

export type PainelIndicadoresMh = {
  oficinaSelecionada: string | null;
  oficinaAusente: boolean;
  /** Janela das métricas históricas (tempo médio e mapa), pela abertura. */
  periodo: PeriodoMh;
  tempos: TempoOficinaMh[];
  materiais: MaterialMh[];
  calor: CalorMh;
  semanas: SemanaBacklogMh[];
  /** null: o cronograma não trouxe preventiva predial — o bloco sai da tela. */
  preventivas: PreventivaMh[] | null;
};

function normalizar(value: string | null | undefined) {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleUpperCase("pt-BR")
    .trim();
}

function texto(value: string | null | undefined, vazio: string) {
  const v = (value ?? "").trim();
  return v || vazio;
}

function cancelada(situacao: string | null | undefined) {
  return normalizar(situacao).includes("CANCEL");
}

function media(valores: number[]) {
  if (!valores.length) return null;
  const soma = valores.reduce((acc, valor) => acc + valor, 0);
  return Math.round((soma / valores.length) * 10) / 10;
}

function horasEntre(inicio: Date, fim: Date) {
  return Math.max(0, (fim.getTime() - inicio.getTime()) / 3_600_000);
}

function fechamentoDe(os: OsMhFonte) {
  return parsePbiDate(os.Fechamento) || parsePbiDate(os.DataDaSolucao);
}

function temMaterial(value: string | null | undefined) {
  const v = normalizar(value);
  if (!v) return false;
  return TERMOS_MATERIAL.some((termo) => v.includes(termo));
}

/** Situação ou pendência aberta equivalente a “aguardando material”. */
export function ehAguardandoMaterial(os: OsMhFonte) {
  if (cancelada(os.SituacaoDaOS)) return false;
  const situacao = normalizar(os.SituacaoDaOS);
  if (situacao.includes("FECHAD") || situacao.includes("ENCERR") || situacao.includes("CONCLU")) return false;
  if (temMaterial(os.PendenciaAberta)) return true;
  if (situacao.includes("AGUARD") && temMaterial(os.SituacaoDaOS)) return true;
  return false;
}

function blobCronograma(item: CronogramaItem) {
  return normalizar(`${item.TipoDeManutencao} ${item.PlanoDeManutencao} ${item.Equipamento} ${item.Observacao}`);
}

/** Preventiva do cronograma que não é de equipamento da EC. */
export function ehPreventivaPredial(item: CronogramaItem) {
  if (classeCronogramaBot(item) !== "Preventiva") return false;
  if (isTipoPredial(item.TipoDeManutencao)) return true;
  const blob = blobCronograma(item);
  if (["REFRIGER", "TAPECAR", "MOSQUITEIR", "HOTELARIA", "PREDIAL", "CIVIL", "OBRAS"].some((t) => blob.includes(t))) {
    return true;
  }
  if (blob.includes("MANUTENCAO") && !blob.includes("EQUIPAMENTO")) return true;
  return false;
}

function recortar(itens: OsMhFonte[], oficinaQuery?: string | null) {
  const prediais = itens.filter((os) => isOficinaManutencaoHospitalar(os.Oficina) && !cancelada(os.SituacaoDaOS));
  const nomes = new Map<string, string>();
  for (const os of prediais) {
    const nome = texto(os.Oficina, "Sem oficina");
    const chave = normalizeOficina(nome);
    if (chave && !nomes.has(chave)) nomes.set(chave, nome);
  }
  const bruto = (oficinaQuery ?? "").trim().slice(0, 120);
  const alvo = normalizeOficina(bruto);
  if (!alvo) return { itens: prediais, oficinaSelecionada: null as string | null, oficinaAusente: false };
  const nome = nomes.get(alvo) ?? null;
  if (!nome) return { itens: [] as OsMhFonte[], oficinaSelecionada: bruto, oficinaAusente: true };
  return {
    itens: prediais.filter((os) => normalizeOficina(os.Oficina) === alvo),
    oficinaSelecionada: nome,
    oficinaAusente: false,
  };
}

function temposDe(itens: OsMhFonte[]): TempoOficinaMh[] {
  const grupos = new Map<string, { oficina: string; atendimento: number[]; conclusao: number[] }>();
  for (const os of itens) {
    const oficina = texto(os.Oficina, "Sem oficina");
    const chave = normalizeOficina(oficina);
    const grupo = grupos.get(chave) ?? { oficina, atendimento: [], conclusao: [] };
    const abertura = parsePbiDate(os.Abertura);
    const atendimento = parsePbiDate(os.DataDoAtendimento);
    const fim = fechamentoDe(os);
    if (abertura && atendimento) grupo.atendimento.push(horasEntre(abertura, atendimento));
    if (abertura && fim) grupo.conclusao.push(Math.max(0, differenceInCalendarDays(fim, abertura)));
    grupos.set(chave, grupo);
  }
  return [...grupos.values()]
    .map((grupo) => ({
      oficina: grupo.oficina,
      atendimentoHoras: media(grupo.atendimento),
      amostrasAtendimento: grupo.atendimento.length,
      conclusaoDias: media(grupo.conclusao),
      amostrasConclusao: grupo.conclusao.length,
    }))
    .sort((a, b) => {
      if (a.conclusaoDias == null && b.conclusaoDias == null) return a.oficina.localeCompare(b.oficina, "pt-BR");
      if (a.conclusaoDias == null) return 1;
      if (b.conclusaoDias == null) return -1;
      if (b.conclusaoDias !== a.conclusaoDias) return b.conclusaoDias - a.conclusaoDias;
      return a.oficina.localeCompare(b.oficina, "pt-BR");
    });
}

function materiaisDe(itens: OsMhFonte[], agora: Date): MaterialMh[] {
  const linhas: MaterialMh[] = [];
  for (const os of itens) {
    if (!ehAguardandoMaterial(os)) continue;
    if (!isOsAbertaPorSituacao(os.SituacaoDaOS) && !temMaterial(os.PendenciaAberta)) continue;
    const marco = parsePbiDate(os.PendenciaAbertaEm) || parsePbiDate(os.Abertura);
    if (!marco) continue;
    const descricao = texto(os.PendenciaAberta, "") || texto(os.SituacaoDaOS, "Aguardando material");
    linhas.push({
      os: texto(os.OS, "—"),
      oficina: texto(os.Oficina, "Sem oficina"),
      setor: texto(os.Setor, "Sem setor"),
      texto: descricao,
      dias: Math.max(0, differenceInCalendarDays(agora, marco)),
    });
  }
  return linhas.sort((a, b) => b.dias - a.dias || a.os.localeCompare(b.os, "pt-BR", { numeric: true }));
}

function calorDe(itens: OsMhFonte[]): CalorMh {
  const porSetor = new Map<string, number>();
  const porOficina = new Map<string, number>();
  const chaveSetor = new Map<string, string>();
  const chaveOficina = new Map<string, string>();
  const celulas = new Map<string, number>();
  for (const os of itens) {
    const setor = texto(os.Setor, "Sem setor");
    const oficina = texto(os.Oficina, "Sem oficina");
    const s = normalizeOficina(setor);
    const o = normalizeOficina(oficina);
    if (!chaveSetor.has(s)) chaveSetor.set(s, setor);
    if (!chaveOficina.has(o)) chaveOficina.set(o, oficina);
    porSetor.set(s, (porSetor.get(s) ?? 0) + 1);
    porOficina.set(o, (porOficina.get(o) ?? 0) + 1);
    const chave = `${s}|${o}`;
    celulas.set(chave, (celulas.get(chave) ?? 0) + 1);
  }
  const setores = [...porSetor.entries()]
    .sort((a, b) => b[1] - a[1] || (chaveSetor.get(a[0]) ?? "").localeCompare(chaveSetor.get(b[0]) ?? "", "pt-BR"))
    .slice(0, SETORES_CALOR);
  const oficinasChave = [...porOficina.entries()]
    .sort((a, b) => b[1] - a[1] || (chaveOficina.get(a[0]) ?? "").localeCompare(chaveOficina.get(b[0]) ?? "", "pt-BR"))
    .slice(0, SETORES_CALOR);
  const valores = setores.map(([setor]) => oficinasChave.map(([oficina]) => celulas.get(`${setor}|${oficina}`) ?? 0));
  const maximo = Math.max(1, ...valores.flat());
  return {
    setores: setores.map(([chave]) => chaveSetor.get(chave) ?? chave),
    oficinas: oficinasChave.map(([chave]) => chaveOficina.get(chave) ?? chave),
    valores,
    maximo,
  };
}

function semanasDe(itens: OsMhFonte[], agora: Date): SemanaBacklogMh[] {
  const fimDesta = startOfWeek(agora, { weekStartsOn: 1 });
  const semanas: SemanaBacklogMh[] = [];
  for (let i = SEMANAS_BACKLOG - 1; i >= 0; i -= 1) {
    const inicio = addDays(fimDesta, -7 * i);
    const fim = addDays(inicio, 7);
    let entradas = 0;
    let saidas = 0;
    let backlog = 0;
    for (const os of itens) {
      const abertura = parsePbiDate(os.Abertura);
      if (!abertura) continue;
      const fechamento = fechamentoDe(os);
      if (abertura >= inicio && abertura < fim) entradas += 1;
      if (fechamento && fechamento >= inicio && fechamento < fim) saidas += 1;
      if (abertura < fim && (!fechamento || fechamento >= fim)) backlog += 1;
    }
    semanas.push({
      inicio: format(inicio, "yyyy-MM-dd"),
      rotulo: format(inicio, "dd/MM"),
      entradas,
      saidas,
      backlog,
    });
  }
  return semanas;
}

function preventivasDe(cronograma: CronogramaItem[] | null, agora: Date): PreventivaMh[] | null {
  if (!cronograma) return null;
  const prediais = cronograma.filter(ehPreventivaPredial);
  if (!prediais.length) return null;
  const limite = addDays(agora, PREVENTIVA_VENCE_EM_DIAS);
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const linhas: PreventivaMh[] = [];
  for (const item of prediais) {
    const ancora = interpretarDataCronograma(item.ProximaRealizacao);
    if (!ancora) continue;
    const dia = new Date(ancora.date.getFullYear(), ancora.date.getMonth(), ancora.mesSomente ? 1 : ancora.date.getDate());
    if (dia > limite) continue;
    linhas.push({
      equipamento: texto(item.Equipamento, "Sem equipamento"),
      setor: texto(item.Setor, "Sem setor"),
      plano: texto(item.PlanoDeManutencao, "Preventiva"),
      proxima: format(dia, "dd/MM/yy"),
      dias: differenceInCalendarDays(hoje, dia),
    });
  }
  return linhas.sort((a, b) => b.dias - a.dias || a.equipamento.localeCompare(b.equipamento, "pt-BR"));
}

export function montarIndicadoresManutencaoHospitalar(
  itens: OsMhFonte[],
  cronograma: CronogramaItem[] | null,
  agora: Date,
  oficinaQuery?: string | null,
  periodoQuery?: string | number | null,
): PainelIndicadoresMh {
  const recorte = recortar(itens, oficinaQuery);
  const periodo = lerPeriodoMh(periodoQuery);
  const historico = recorte.itens.filter((os) => aberturaNoPeriodoMh(os.Abertura, agora, periodo));
  return {
    oficinaSelecionada: recorte.oficinaSelecionada,
    oficinaAusente: recorte.oficinaAusente,
    periodo,
    tempos: temposDe(historico),
    materiais: materiaisDe(recorte.itens, agora),
    calor: calorDe(historico),
    semanas: semanasDe(recorte.itens, agora),
    preventivas: preventivasDe(cronograma, agora),
  };
}
