/**
 * Itens do relatório a partir da mesma cópia do cronograma que a API do bot lê.
 * Preventiva, TSE e calibração com vencida=true. Não consulta OS.
 */
import { normalizarChave } from "@/lib/bot/api/chave";
import { lerLista } from "@/lib/bot/api/copia";
import { cronogramaNoEscopoBot } from "@/lib/bot/api/escopo";
import { semAcento, texto } from "@/lib/ec/texto";
import { chaveTag, datasPorTipo, type DatasTipoInterna } from "@/lib/pbi/cronograma-datas";
import { paredeSaoPaulo, parsePbiDate } from "@/lib/pbi/dates";
import type { CronogramaItem, EquipamentoItem } from "@/lib/pbi/types";
import { differenceInCalendarDays } from "date-fns";

export type TipoRelatorio = "Preventiva" | "TSE" | "Calibração";

export type ItemVencido = {
  setor: string;
  patrimonio: string;
  equipamento: string;
  tipo: TipoRelatorio;
  dias: number;
};

export type ItemFora = {
  setor: string;
  patrimonio: string;
  equipamento: string;
  motivo: "sem plano" | "sem data";
};

export type RelatorioVencidos = {
  vencidos: ItemVencido[];
  fora: ItemFora[];
};

const TIPOS: Array<[TipoRelatorio, keyof ReturnType<typeof datasPorTipo>]> = [
  ["Preventiva", "preventiva"],
  ["TSE", "tse"],
  ["Calibração", "calibracao"],
];

function campo(valor: string | null | undefined) {
  return texto(valor).replace(/[*_\r\n]+/g, " ").replace(/\s+/g, " ").trim();
}

function nomeSetor(valor: string) {
  const limpo = campo(valor);
  return (limpo || "Sem setor").toLocaleUpperCase("pt-BR");
}

function patrimonioDe(bruto: string | null | undefined, tag: string) {
  return campo(bruto) || tag || "—";
}

function chaveLinha(tag: string, equipamento: string, setor: string) {
  const tagChave = chaveTag(tag);
  if (tagChave) return `tag:${tagChave}`;
  return `eq:${normalizarChave(equipamento)}|${normalizarChave(setor)}`;
}

export function diasDesdeProxima(proxima: string, relogio: Date) {
  const hoje = new Date(relogio.getFullYear(), relogio.getMonth(), relogio.getDate());
  const dia = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(proxima);
  if (dia) {
    const data = new Date(Number(dia[3]), Number(dia[2]) - 1, Number(dia[1]));
    return Math.max(1, differenceInCalendarDays(hoje, data));
  }
  const mes = /^(\d{2})\/(\d{4})$/.exec(proxima);
  if (mes) {
    const limite = new Date(Number(mes[2]), Number(mes[1]), 1);
    return Math.max(1, differenceInCalendarDays(hoje, limite));
  }
  return 1;
}

function equipamentoAtivo(item: EquipamentoItem, relogio: Date) {
  const bruto = texto(item["DataDeInativação"]);
  if (bruto) {
    const data = parsePbiDate(bruto);
    if (!data) return false;
    const hoje = new Date(relogio.getFullYear(), relogio.getMonth(), relogio.getDate());
    if (data < hoje) return false;
  }
  const status = semAcento(item.Status);
  if (!status) return true;
  return status === "ATIVO";
}

type Acum = {
  tag: string;
  patrimonio: string;
  equipamento: string;
  setor: string;
  planos: CronogramaItem[];
};

export function classificar(parque: EquipamentoItem[], planos: CronogramaItem[], instante: Date): RelatorioVencidos {
  const relogio = paredeSaoPaulo(instante);
  const mapa = new Map<string, Acum>();
  const inativos = new Set<string>();

  const garantir = (chave: string, base: Omit<Acum, "planos">) => {
    const atual = mapa.get(chave);
    if (!atual) {
      mapa.set(chave, { ...base, planos: [] });
      return;
    }
    if (atual.patrimonio === "—" && base.patrimonio !== "—") atual.patrimonio = base.patrimonio;
    if (!atual.equipamento && base.equipamento) atual.equipamento = base.equipamento;
    if (atual.setor === "SEM SETOR" && base.setor !== "SEM SETOR") atual.setor = base.setor;
  };

  for (const item of parque) {
    const tag = campo(item.Tag);
    const equipamento = campo(item.Equipamento);
    const setor = nomeSetor(item.Setor);
    const chave = chaveLinha(tag, equipamento, setor);
    if (!equipamentoAtivo(item, relogio)) {
      inativos.add(chave);
      mapa.delete(chave);
      continue;
    }
    garantir(chave, {
      tag,
      patrimonio: patrimonioDe(item.Patrimonio, tag),
      equipamento,
      setor,
    });
  }

  for (const item of planos) {
    if (!cronogramaNoEscopoBot(item)) continue;
    const tag = campo(item.Tag);
    const equipamento = campo(item.Equipamento);
    const setor = nomeSetor(item.Setor);
    const chave = chaveLinha(tag, equipamento, setor);
    if (inativos.has(chave)) continue;
    garantir(chave, {
      tag,
      patrimonio: patrimonioDe(undefined, tag),
      equipamento,
      setor,
    });
    mapa.get(chave)!.planos.push(item);
  }

  const vencidos: ItemVencido[] = [];
  const fora: ItemFora[] = [];
  for (const linha of mapa.values()) {
    const datas = datasPorTipo(linha.planos, relogio);
    let temData = false;
    const daLinha: ItemVencido[] = [];
    for (const [tipo, chave] of TIPOS) {
      const bloco: DatasTipoInterna = datas[chave];
      if (bloco.proxima) temData = true;
      if (!bloco.vencida || !bloco.proxima) continue;
      daLinha.push({
        setor: linha.setor,
        patrimonio: linha.patrimonio,
        equipamento: linha.equipamento || "—",
        tipo,
        dias: diasDesdeProxima(bloco.proxima, relogio),
      });
    }
    if (daLinha.length) {
      vencidos.push(...daLinha);
      continue;
    }
    if (!temData) {
      fora.push({
        setor: linha.setor,
        patrimonio: linha.patrimonio,
        equipamento: linha.equipamento || "—",
        motivo: linha.planos.length ? "sem data" : "sem plano",
      });
    }
  }

  vencidos.sort(
    (a, b) =>
      a.setor.localeCompare(b.setor, "pt-BR") ||
      b.dias - a.dias ||
      a.patrimonio.localeCompare(b.patrimonio, "pt-BR") ||
      a.tipo.localeCompare(b.tipo, "pt-BR"),
  );
  fora.sort(
    (a, b) =>
      a.setor.localeCompare(b.setor, "pt-BR") ||
      a.patrimonio.localeCompare(b.patrimonio, "pt-BR") ||
      a.equipamento.localeCompare(b.equipamento, "pt-BR"),
  );
  return { vencidos, fora };
}

export function lerFonte(instante = new Date()):
  | { ok: true; parque: EquipamentoItem[]; planos: CronogramaItem[] }
  | { ok: false; motivo: string } {
  const cronograma = lerLista("cronograma", instante.getTime());
  if (!cronograma.ok) return { ok: false, motivo: "Cópia do cronograma indisponível." };
  const parque = lerLista("equipamentos", instante.getTime());
  if (!parque.ok) return { ok: false, motivo: "Cópia do parque indisponível." };
  return {
    ok: true,
    parque: parque.itens as EquipamentoItem[],
    planos: cronograma.itens as CronogramaItem[],
  };
}
