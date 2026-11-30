/**
 * Plano de calibração por setor, agregado por mês.
 * A lógica do mês é a de `lib/ec/programadas-mes.ts` (cronograma + periodicidade).
 * O texto de ajuda só existe se `AIONSCOPE_BOT_AJUDA_EFFORT_CALIBRACAO` estiver preenchida.
 */
import { semAcento, texto } from "@/lib/ec/texto";
import { nowInSaoPaulo, parsePbiDate } from "@/lib/pbi/dates";
import { parsePeriodicidadeMeses, plannedMonthsInYear } from "@/lib/pbi/cronograma-anual";
import { classeCronogramaBot, datasPorTipo, datasPublicas, chaveTag } from "@/lib/pbi/cronograma-datas";
import type { CronogramaItem } from "@/lib/pbi/types";
import { contextoBot, papelAssistencial, papelGestao, veCronogramaCompleto } from "./acesso";
import { casaRegistroComVinculo } from "./setor-usuario";
import { listarApelidos } from "./apelidos";
import { nomesSetorNaCopia } from "./catalogo-setor";
import { normalizarChave } from "./chave";
import { lerLista } from "./copia";
import { cronogramaNoEscopoBot } from "./escopo";
import { recortarParaSetor } from "./recorte-setor";
import { copiaIndisponivel, json } from "./http";
import { decidirSetor, nomeDaChave, respostaDecisaoSetor } from "./setor-match";

export const AJUDA_CALIBRACAO_ENV = "AIONSCOPE_BOT_AJUDA_EFFORT_CALIBRACAO";

export function ajudaCalibracao() {
  const valor = process.env[AJUDA_CALIBRACAO_ENV];
  if (valor == null || valor.trim() === "") return null;
  return valor;
}

function chaveEquipamento(item: CronogramaItem, indice: number) {
  const tag = texto(item.Tag);
  if (tag) return `tag:${semAcento(tag)}`;
  const equipamento = texto(item.Equipamento);
  if (!equipamento && !texto(item.Modelo) && !texto(item.Fabricante)) return `linha:${indice}`;
  return `eq:${semAcento(equipamento)}|${semAcento(item.Modelo)}|${semAcento(item.Fabricante)}`;
}

function ehCalibracao(item: CronogramaItem) {
  return classeCronogramaBot(item) === "Calibração";
}

function equipamentosDoSetor(
  itens: CronogramaItem[],
  aceita: (item: CronogramaItem) => boolean,
  agora: Date,
  restringirSetor: boolean,
) {
  const grupos = new Map<string, CronogramaItem[]>();
  const nomes = new Map<string, { tag: string; equipamento: string }>();
  itens.forEach((item, indice) => {
    if (!aceita(item)) return;
    if (!cronogramaNoEscopoBot(item) || !ehCalibracao(item)) return;
    const tag = texto(item.Tag);
    const chave = chaveTag(tag) || `linha:${indice}`;
    const grupo = grupos.get(chave) ?? [];
    grupo.push(item);
    grupos.set(chave, grupo);
    if (!nomes.has(chave)) nomes.set(chave, { tag, equipamento: texto(item.Equipamento) });
  });
  return [...grupos.entries()]
    .map(([chave, linhas]) => {
      const recorte = recortarParaSetor(datasPorTipo(linhas, agora), true, restringirSetor);
      if (!recorte || (restringirSetor && !recorte.calibracao.proxima)) return null;
      const nome = nomes.get(chave)!;
      return {
        tag: nome.tag,
        equipamento: nome.equipamento,
        ...datasPublicas(recorte.calibracao),
      };
    })
    .filter((linha) => linha != null)
    .sort((a, b) => a.tag.localeCompare(b.tag, "pt-BR") || a.equipamento.localeCompare(b.equipamento, "pt-BR"));
}

function mesesDoSetor(
  itens: CronogramaItem[],
  aceita: (item: CronogramaItem) => boolean,
  ano: number,
  agora: Date,
  restringirSetor: boolean,
) {
  const porMes = new Map<string, Set<string>>();
  const grupos = new Map<string, CronogramaItem[]>();
  itens.forEach((item, indice) => {
    if (!aceita(item) || !cronogramaNoEscopoBot(item) || !ehCalibracao(item)) return;
    const chave = chaveTag(texto(item.Tag)) || `linha:${indice}`;
    const grupo = grupos.get(chave) ?? [];
    grupo.push(item);
    grupos.set(chave, grupo);
  });
  for (const linhas of grupos.values()) {
    const recorte = recortarParaSetor(datasPorTipo(linhas, agora), true, restringirSetor);
    if (!recorte?.calibracao.proxima) continue;
    linhas.forEach((item, indice) => {
      const meses = plannedMonthsInYear({
        proxima: parsePbiDate(item.ProximaRealizacao),
        ultima: parsePbiDate(item.DataDaUltima),
        intervalMonths: parsePeriodicidadeMeses(item.Perioridicade),
        year: ano,
      });
      const chave = chaveEquipamento(item, indice);
      const ancora = parsePbiDate(item.ProximaRealizacao) ?? parsePbiDate(item.DataDaUltima);
      const marcar = (rotulo: string) => {
        const grupo = porMes.get(rotulo) ?? new Set<string>();
        grupo.add(chave);
        porMes.set(rotulo, grupo);
      };
      for (const mes of meses) {
        if (mes < 0 || mes > 11) continue;
        const anoMes = ancora && ancora.getFullYear() === ano + 1 && ancora.getMonth() === mes ? ano + 1 : ano;
        marcar(`${anoMes}-${String(mes + 1).padStart(2, "0")}`);
      }
      const intervalo = parsePeriodicidadeMeses(item.Perioridicade);
      if ((intervalo == null || intervalo <= 0) && ancora && (ancora.getFullYear() === ano || ancora.getFullYear() === ano + 1)) {
        marcar(`${ancora.getFullYear()}-${String(ancora.getMonth() + 1).padStart(2, "0")}`);
      }
    });
  }
  return [...porMes.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([mes, equipamentos]) => ({
      mes,
      equipamentos: equipamentos.size,
    }));
}

export function consultarCalibracao(request: Request, usuarioId: string, agora = nowInSaoPaulo()) {
  const params = new URL(request.url).searchParams;
  const setor = params.get("setor")?.trim() ?? "";
  const anoBruto = params.get("ano")?.trim() ?? "";
  const ano = anoBruto ? Number(anoBruto) : agora.getFullYear();
  if (anoBruto && (!/^\d{4}$/.test(anoBruto) || ano < 2000 || ano > 2100)) {
    return json(400, { ok: false, message: "Ano inválido." });
  }

  const ctx = contextoBot(usuarioId);
  const assistencial = papelAssistencial(ctx.papel);
  if (assistencial && ctx.vinculos.length === 0) {
    return respostaDecisaoSetor({ tipo: "nao_cadastrado" })!;
  }
  if (!setor && !papelAssistencial(ctx.papel)) return json(400, { ok: false, message: "Informe o setor." });
  const copia = lerLista("cronograma");
  if (!copia.ok) return copiaIndisponivel(copia.motivo, copia.motivo === "expirada" ? copia : undefined);
  const os = lerLista("os-analitico");
  const parque = lerLista("equipamentos");
  const itens = copia.itens as CronogramaItem[];
  const nomes = nomesSetorNaCopia(os.ok ? os : null, parque.ok ? parque : null, { ok: true, itens, fetchedAt: copia.fetchedAt, idadeSegundos: copia.idadeSegundos });
  const ajuda = ajudaCalibracao();
  const base = { fetchedAt: copia.fetchedAt, idadeSegundos: copia.idadeSegundos, comoConsultarNoEffort: ajuda };
  const noSetor = itens.filter(cronogramaNoEscopoBot);
  if (assistencial) {
    if (ctx.vinculos.length > 1) {
      const candidatos = ctx.vinculos
        .map((item) => (item.nome || item.codigo).toLocaleUpperCase("pt-BR"))
        .sort((a, b) => a.localeCompare(b, "pt-BR"))
        .map((nome, indice) => ({ ordem: indice + 1, setor: nome }));
      return json(200, { ok: true, status: "ambiguo", candidatos, ...base });
    }
    const aceita = (item: CronogramaItem) => casaRegistroComVinculo(item, ctx.vinculos);
    const nome = ctx.vinculos[0]!;
    return json(200, {
      ok: true,
      status: "ok",
      setor: (nome.nome || nome.codigo).toLocaleUpperCase("pt-BR"),
      ano,
      meses: mesesDoSetor(noSetor, aceita, ano, agora, !veCronogramaCompleto(ctx.papel)),
      equipamentos: equipamentosDoSetor(noSetor, aceita, agora, !veCronogramaCompleto(ctx.papel)),
      ...base,
    });
  }
  const gestao = papelGestao(ctx.papel);
  const restrito = !gestao && ctx.vinculos.length > 0;
  const nomesBusca = restrito
    ? nomes.filter((nome) => casaRegistroComVinculo({ Setor: nome ?? "" }, ctx.vinculos))
    : nomes;
  const decisao = decidirSetor({
    assistencial: false,
    gestao,
    vinculos: restrito ? [] : ctx.setores,
    consulta: setor,
    nomesNaCopia: nomesBusca,
    modo: "unico",
    apelidos: listarApelidos(),
  });
  const especial = respostaDecisaoSetor(decisao, base);
  if (especial) return especial;
  if (decisao.tipo !== "chaves" || decisao.chaves.size !== 1) {
    return json(400, { ok: false, message: "Informe o setor." });
  }
  const chave = [...decisao.chaves][0]!;
  const aceita = (item: CronogramaItem) => normalizarChave(item.Setor) === chave;
  const restringir = !veCronogramaCompleto(ctx.papel);
  return json(200, {
    ok: true,
    status: "ok",
    setor: nomeDaChave(chave, nomes),
    ano,
    meses: mesesDoSetor(noSetor, aceita, ano, agora, restringir),
    equipamentos: equipamentosDoSetor(noSetor, aceita, agora, restringir),
    ...base,
  });
}
