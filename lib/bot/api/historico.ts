/**
 * Histórico de corretivas por setor e ano: ranking, mau uso e custo.
 * Só a cópia (os-analitico). Não chama o Effort.
 */
import { texto } from "@/lib/ec/texto";
import { parseBrNumber, nowInSaoPaulo, parsePbiDate, paredeSaoPaulo } from "@/lib/pbi/dates";
import { format } from "date-fns";
import { isMauUsoOs } from "@/lib/pbi/mau-uso";
import type { OsAnaliticoItem } from "@/lib/pbi/types";
import { contextoBot, papelAssistencial, papelGestao } from "./acesso";
import { listarApelidos } from "./apelidos";
import { carregarNomesSetorBot } from "./catalogo-setor";
import { chaveTag } from "@/lib/pbi/cronograma-datas";
import { lerLista } from "./copia";
import { ehCorretivaOs } from "./corretiva";
import { oficinaNoEscopoBot } from "./escopo";
import { copiaIndisponivel, json } from "./http";
import { decidirSetor, nomeDaChave, respostaDecisaoSetor } from "./setor-match";
import { casaRegistroComVinculo } from "./setor-usuario";
import { normalizarChave } from "./chave";

export const HISTORICO_DISPONIVEL_DE = "2025-01-01";

export const CRITERIO_MAU_USO =
  "A mesma regra da Sala: busca, sem acento e sem caixa, palavras de mau uso / uso indevido nos campos Causa, Ocorrencia, ObservacaoDaOS, Servico, Pendencia e JustificativaEncerramento.";

export const AVISO_CUSTO_PARCIAL =
  "O custo na base é parcial: a maioria das OS vem com R$ 0,00 e não há desdobramento em peças, serviços ou compras.";

export const AVISO_ANO_FORA =
  "O ano pedido está fora do recorte disponível. A cópia de OS cobre de 01/01/2025 em diante.";

type LinhaEquipamento = {
  tag: string | null;
  chave: string;
  equipamento: string;
  modelo: string;
  quantidade: number;
  ultima: Date | null;
  mauUso: number;
  custo: number;
  osComCusto: number;
};

function anoDaAbertura(valor: string | null | undefined): number | null {
  const data = parsePbiDate(valor);
  if (!data) return null;
  return paredeSaoPaulo(data).getFullYear();
}

function dataISO(valor: Date | null) {
  return valor ? format(valor, "yyyy-MM-dd") : null;
}

function arredondar(valor: number) {
  return Math.round(valor * 100) / 100;
}

function projetarLinha(linha: LinhaEquipamento) {
  return {
    tag: linha.tag,
    equipamento: linha.equipamento || null,
    modelo: linha.modelo || null,
    quantidade: linha.quantidade,
    ultimaOs: dataISO(linha.ultima),
  };
}

function projetarCusto(linha: LinhaEquipamento) {
  return {
    tag: linha.tag,
    equipamento: linha.equipamento || null,
    total: arredondar(linha.custo),
    osComCusto: linha.osComCusto,
  };
}

function projetarMauUso(linha: LinhaEquipamento) {
  return {
    tag: linha.tag,
    equipamento: linha.equipamento || null,
    quantidade: linha.mauUso,
  };
}

export function consultarHistorico(request: Request, usuarioId: string, agora = new Date()) {
  const params = new URL(request.url).searchParams;
  const consulta = params.get("setor")?.trim() ?? "";
  const anoBruto = params.get("ano")?.trim() ?? "";
  const hoje = paredeSaoPaulo(agora);
  const ano = anoBruto ? Number(anoBruto) : nowInSaoPaulo().getFullYear();
  if (anoBruto && (!/^\d{4}$/.test(anoBruto) || ano < 2000 || ano > 2100)) {
    return json(400, { ok: false, message: "Ano inválido." });
  }

  const ctx = contextoBot(usuarioId);
  const assistencial = papelAssistencial(ctx.papel);
  if (assistencial && ctx.vinculos.length === 0) {
    return respostaDecisaoSetor({ tipo: "nao_cadastrado" })!;
  }

  const copia = lerLista("os-analitico", agora.getTime());
  if (!copia.ok) return copiaIndisponivel(copia.motivo, copia.motivo === "expirada" ? copia : undefined);

  const catalogo = carregarNomesSetorBot(agora.getTime());
  const gestao = papelGestao(ctx.papel);
  const restrito = !gestao && ctx.vinculos.length > 0;
  const meta = { fetchedAt: copia.fetchedAt, idadeSegundos: copia.idadeSegundos };
  const recorte = recorteDisponivel(copia.itens as OsAnaliticoItem[], ano, hoje.getFullYear());

  if (!consulta && !assistencial) return json(400, { ok: false, message: "Informe o setor." });

  let aceita: (item: OsAnaliticoItem) => boolean = () => true;
  let setorNome: string | null = null;

  if (assistencial) {
    aceita = (item) => casaRegistroComVinculo(item, ctx.vinculos);
    if (ctx.vinculos.length === 1) {
      const unico = ctx.vinculos[0]!;
      setorNome = (unico.nome || unico.codigo).toLocaleUpperCase("pt-BR");
    } else {
      const candidatos = ctx.vinculos
        .map((item) => (item.nome || item.codigo).toLocaleUpperCase("pt-BR"))
        .sort((a, b) => a.localeCompare(b, "pt-BR"))
        .map((nome, indice) => ({ ordem: indice + 1, setor: nome }));
      return json(200, { ok: true, status: "ambiguo", candidatos, recorte, ...meta });
    }
  } else {
    const nomesBusca = restrito
      ? catalogo.nomes.filter((nome) => casaRegistroComVinculo({ Setor: nome ?? "" }, ctx.vinculos))
      : catalogo.nomes;
    const decisao = decidirSetor({
      assistencial: false,
      gestao,
      vinculos: restrito ? [] : ctx.setores,
      consulta,
      nomesNaCopia: nomesBusca,
      modo: "unico",
      apelidos: listarApelidos(),
    });
    const especial = respostaDecisaoSetor(decisao, { ...meta, recorte });
    if (especial) return especial;
    if (decisao.tipo !== "chaves") return json(400, { ok: false, message: "Informe o setor." });
    aceita = (item) => {
      if (restrito && !casaRegistroComVinculo(item, ctx.vinculos)) return false;
      return decisao.chaves.has(normalizarChave(item.Setor));
    };
    if (decisao.chaves.size === 1) setorNome = nomeDaChave([...decisao.chaves][0]!, catalogo.nomes);
  }

  const noAno = (copia.itens as OsAnaliticoItem[]).filter((item) => {
    if (!oficinaNoEscopoBot(item.Oficina)) return false;
    if (!ehCorretivaOs(item)) return false;
    if (!aceita(item)) return false;
    return anoDaAbertura(item.Abertura) === ano;
  });

  const mapa = new Map<string, LinhaEquipamento>();
  const semTag: LinhaEquipamento = {
    tag: null,
    chave: "sem-tag",
    equipamento: "",
    modelo: "",
    quantidade: 0,
    ultima: null,
    mauUso: 0,
    custo: 0,
    osComCusto: 0,
  };

  for (const item of noAno) {
    const data = parsePbiDate(item.Abertura);
    const custo = parseBrNumber(item.Custo) ?? 0;
    const mau = isMauUsoOs(item);
    const tag = texto(item.Tag);
    const chave = chaveTag(tag);
    const alvo = chave
      ? mapa.get(chave) ??
        (() => {
          const criado: LinhaEquipamento = {
            tag: tag || null,
            chave,
            equipamento: texto(item.Equipamento),
            modelo: texto(item.Modelo),
            quantidade: 0,
            ultima: null,
            mauUso: 0,
            custo: 0,
            osComCusto: 0,
          };
          mapa.set(chave, criado);
          return criado;
        })()
      : semTag;
    if (chave && !alvo.equipamento && texto(item.Equipamento)) alvo.equipamento = texto(item.Equipamento);
    if (chave && !alvo.modelo && texto(item.Modelo)) alvo.modelo = texto(item.Modelo);
    alvo.quantidade += 1;
    if (data && (!alvo.ultima || data > alvo.ultima)) alvo.ultima = data;
    if (mau) alvo.mauUso += 1;
    if (custo > 0) {
      alvo.custo += custo;
      alvo.osComCusto += 1;
    }
  }

  const comTag = [...mapa.values()].sort(
    (a, b) => b.quantidade - a.quantidade || (a.tag ?? "").localeCompare(b.tag ?? "", "pt-BR"),
  );
  const custoTotal = arredondar(comTag.reduce((s, l) => s + l.custo, 0) + semTag.custo);
  const osComCusto = comTag.reduce((s, l) => s + l.osComCusto, 0) + semTag.osComCusto;
  const mauTotal = comTag.reduce((s, l) => s + l.mauUso, 0) + semTag.mauUso;

  return json(200, {
    ok: true,
    status: "ok",
    setor: setorNome,
    ano,
    ranking: comTag.map(projetarLinha),
    semTag: { quantidade: semTag.quantidade, ultimaOs: dataISO(semTag.ultima) },
    mauUso: {
      criterio: CRITERIO_MAU_USO,
      total: mauTotal,
      semTag: semTag.mauUso,
      porEquipamento: comTag.filter((l) => l.mauUso > 0).map(projetarMauUso),
    },
    custo: {
      total: custoTotal,
      osComCusto,
      osNoPeriodo: noAno.length,
      aviso: AVISO_CUSTO_PARCIAL,
      semTag: { total: arredondar(semTag.custo), osComCusto: semTag.osComCusto },
      porEquipamento: comTag.filter((l) => l.custo > 0 || l.osComCusto > 0).map(projetarCusto),
    },
    recorte,
    ...meta,
  });
}

function recorteDisponivel(itens: OsAnaliticoItem[], ano: number, anoCorrente: number) {
  let min: string | null = null;
  let max: string | null = null;
  for (const item of itens) {
    const data = parsePbiDate(item.Abertura);
    if (!data) continue;
    const dia = format(paredeSaoPaulo(data), "yyyy-MM-dd");
    if (!min || dia < min) min = dia;
    if (!max || dia > max) max = dia;
  }
  const fora = ano < 2025 || ano > anoCorrente;
  return {
    disponivelDe: HISTORICO_DISPONIVEL_DE,
    aberturaMin: min,
    aberturaMax: max,
    avisoAnoFora: fora ? AVISO_ANO_FORA : null,
  };
}
