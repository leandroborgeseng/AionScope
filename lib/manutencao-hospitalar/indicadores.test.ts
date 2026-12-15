import assert from "node:assert/strict";
import test from "node:test";
import { format, subDays } from "date-fns";
import type { CronogramaItem } from "@/lib/pbi/types";
import { montarPainelManutencaoHospitalar, type OsMhFonte } from "./agregar";
import {
  META_ATENDIMENTO_HORAS,
  META_CONCLUSAO_DIAS,
  ehAguardandoMaterial,
  ehPreventivaPredial,
  montarIndicadoresManutencaoHospitalar,
  rotuloAtendimento,
  rotuloConclusao,
} from "./indicadores";
import { inicioPeriodoMh, lerPeriodoMh, rotuloPeriodoMh } from "./periodo";
import { hrefManutencaoHospitalar } from "./rotas";

const agora = new Date(2026, 11, 15, 15, 0, 0);

function abertura(dias: number) {
  return format(subDays(agora, dias), "dd/MM/yyyy HH:mm");
}

function os(parcial: Partial<OsMhFonte> & Pick<OsMhFonte, "OS">): OsMhFonte {
  return {
    Oficina: "REFRIGERAÇÃO",
    Setor: "UTI",
    Prioridade: "NORMAL",
    TecnicoResolvedor: "Ana",
    Abertura: abertura(2),
    SituacaoDaOS: "Aberta",
    ...parcial,
  };
}

function plano(parcial: Partial<CronogramaItem>): CronogramaItem {
  return {
    Empresa: "HSJ",
    CentroDeCusto: "HSJ",
    Setor: "NUTRIÇÃO",
    Equipamento: "CÂMARA",
    Fabricante: "",
    Modelo: "",
    Tag: "",
    PlanoDeManutencao: "PREVENTIVA REFRIGERAÇÃO",
    TipoDeManutencao: "M - PREVENTIVA",
    DataDaUltima: "",
    ProximaRealizacao: "01/12/2026",
    Perioridicade: "6",
    Observacao: "",
    ...parcial,
  };
}

test("metas ficam nas constantes pedidas", () => {
  assert.equal(META_ATENDIMENTO_HORAS, 24);
  assert.equal(META_CONCLUSAO_DIAS, 7);
  assert.equal(rotuloAtendimento(24), "24h");
  assert.equal(rotuloAtendimento(48), "48h");
  assert.equal(rotuloAtendimento(1080), "45,0d");
  assert.equal(rotuloAtendimento(null), "—");
  assert.equal(rotuloConclusao(104.3), "104,3d");
});

test("tempo médio, material e backlog", () => {
  const itens: OsMhFonte[] = [
    os({
      OS: "1",
      Abertura: "14/12/2026 08:00",
      DataDoAtendimento: "15/12/2026 08:00",
      Setor: "UTI",
    }),
    os({
      OS: "2",
      Abertura: "13/12/2026 08:00",
      DataDoAtendimento: "13/12/2026 20:00",
      Setor: "UTI",
    }),
    os({
      OS: "3",
      Abertura: "01/12/2026 08:00",
      Fechamento: "08/12/2026 08:00",
      SituacaoDaOS: "Fechada",
      Setor: "UTI",
    }),
    os({
      OS: "4",
      Abertura: abertura(4),
      PendenciaAberta: "AGUARDANDO MATERIAL",
      PendenciaAbertaEm: abertura(4),
      Setor: "CME",
    }),
    os({ OS: "5", SituacaoDaOS: "Aguardando material", Abertura: abertura(9), Setor: "CME" }),
    os({ OS: "6", Oficina: "ENGENHARIA CLÍNICA", Setor: "UTI", Abertura: abertura(1) }),
    os({ OS: "7", SituacaoDaOS: "Cancelada", Setor: "UTI", Abertura: abertura(1) }),
    os({ OS: "8", Oficina: "TAPEÇARIA", Setor: "RECEPÇÃO", Abertura: abertura(1) }),
  ];
  const painel = montarIndicadoresManutencaoHospitalar(itens, null, agora, null);
  const frio = painel.tempos.find((item) => item.oficina === "REFRIGERAÇÃO");
  assert.equal(frio?.amostrasAtendimento, 2);
  assert.equal(frio?.atendimentoHoras, 18);
  assert.equal(frio?.conclusaoDias, 7);
  assert.equal(painel.periodo, 12);
  assert.deepEqual(
    painel.materiais.map((item) => item.os),
    ["5", "4"],
  );
  assert.equal(painel.materiais[0]?.dias, 9);
  assert.equal(painel.semanas.length, 12);
  assert.equal(painel.semanas.reduce((soma, semana) => soma + semana.entradas, 0) >= 3, true);
  assert.equal(painel.preventivas, null);
  assert.equal(painel.calor.setores[0], "UTI");

  const filtrado = montarIndicadoresManutencaoHospitalar(itens, [], agora, "tapecaria");
  assert.equal(filtrado.oficinaSelecionada, "TAPEÇARIA");
  assert.equal(filtrado.tempos.length, 1);
  assert.equal(filtrado.materiais.length, 0);
});

test("oficinas saem da pior conclusão para a melhor", () => {
  const itens = [
    os({ OS: "a", Oficina: "HOTELARIA", Abertura: "01/12/2026 08:00", Fechamento: "20/12/2026 08:00", SituacaoDaOS: "Fechada" }),
    os({ OS: "b", Oficina: "TAPEÇARIA", Abertura: "01/12/2026 08:00", Fechamento: "05/12/2026 08:00", SituacaoDaOS: "Fechada" }),
    os({ OS: "c", Oficina: "CIVIL/ OBRAS", Abertura: "01/12/2026 08:00", SituacaoDaOS: "Aberta" }),
  ];
  const tempos = montarIndicadoresManutencaoHospitalar(itens, null, agora, null).tempos;
  assert.deepEqual(
    tempos.map((item) => item.oficina),
    ["HOTELARIA", "TAPEÇARIA", "CIVIL/ OBRAS"],
  );
});

test("aguardando material usa a pendência aberta, não a situação fechada", () => {
  assert.equal(ehAguardandoMaterial(os({ OS: "1", PendenciaAberta: "AGUARDANDO PEÇA" })), true);
  assert.equal(ehAguardandoMaterial(os({ OS: "2", SituacaoDaOS: "Aguardando compra" })), true);
  assert.equal(ehAguardandoMaterial(os({ OS: "3", SituacaoDaOS: "Fechada", PendenciaAberta: "AGUARDANDO MATERIAL" })), false);
  assert.equal(ehAguardandoMaterial(os({ OS: "4", SituacaoDaOS: "Aberta" })), false);
});

test("preventiva predial entra e a de equipamento da EC fica de fora", () => {
  const itens = [
    plano({}),
    plano({
      TipoDeManutencao: "A - PREVENTIVA",
      PlanoDeManutencao: "PREVENTIVA EQUIPAMENTOS",
      Equipamento: "MONITOR",
      ProximaRealizacao: "01/12/2026",
    }),
    plano({
      TipoDeManutencao: "M - PREVENTIVA",
      PlanoDeManutencao: "PREVENTIVA CIVIL",
      Equipamento: "LAJE",
      Setor: "COBERTURA",
      ProximaRealizacao: "20/01/2027",
    }),
  ];
  assert.equal(ehPreventivaPredial(itens[0]!), true);
  assert.equal(ehPreventivaPredial(itens[1]!), false);
  const painel = montarIndicadoresManutencaoHospitalar([], itens, agora, null);
  assert.ok(painel.preventivas);
  assert.equal(painel.preventivas?.some((item) => item.equipamento === "MONITOR"), false);
  assert.equal(painel.preventivas?.some((item) => item.equipamento === "CÂMARA"), true);
  assert.equal(painel.preventivas?.some((item) => item.equipamento === "LAJE"), false);

  const soEc = montarIndicadoresManutencaoHospitalar([], [itens[1]!], agora, null);
  assert.equal(soEc.preventivas, null);
});

test("período recorta tempo e mapa pela abertura e preserva abertas e backlog", () => {
  assert.equal(lerPeriodoMh(undefined), 12);
  assert.equal(lerPeriodoMh("9"), 12);
  assert.equal(lerPeriodoMh("24"), 24);
  assert.equal(rotuloPeriodoMh(3), "últimos 3 meses");
  assert.equal(format(inicioPeriodoMh(agora, 3), "dd/MM/yyyy"), "15/09/2026");
  assert.equal(format(inicioPeriodoMh(agora, 24), "dd/MM/yyyy"), "15/12/2024");

  const itens = [
    os({ OS: "recente", Abertura: "01/12/2026 08:00", DataDoAtendimento: "01/12/2026 20:00", Fechamento: "05/12/2026 08:00", SituacaoDaOS: "Fechada" }),
    os({ OS: "limite", Abertura: "15/09/2026 08:00", Fechamento: "16/09/2026 08:00", SituacaoDaOS: "Fechada", Setor: "CME" }),
    os({ OS: "antes", Abertura: "14/09/2026 23:00", Fechamento: "20/09/2026 08:00", SituacaoDaOS: "Fechada", Setor: "LAB" }),
    os({ OS: "seis", Abertura: "01/08/2026 08:00", Fechamento: "10/08/2026 08:00", SituacaoDaOS: "Fechada", Setor: "RX" }),
    os({ OS: "doze", Abertura: "20/01/2026 08:00", Fechamento: "01/02/2026 08:00", SituacaoDaOS: "Fechada", Setor: "ALMOX" }),
    os({ OS: "vinte", Abertura: "01/03/2025 08:00", Fechamento: "20/03/2025 08:00", SituacaoDaOS: "Fechada", Setor: "FARMÁCIA" }),
    os({ OS: "fora", Abertura: "01/01/2024 08:00", Fechamento: "01/02/2024 08:00", SituacaoDaOS: "Fechada", Setor: "CAPELA" }),
    os({ OS: "aberta-velha", Abertura: "01/01/2024 08:00", SituacaoDaOS: "Aberta", Prioridade: "ALTA (MÁX. 2HS)" }),
  ];

  const amostras = (periodo: string | number) =>
    montarIndicadoresManutencaoHospitalar(itens, null, agora, null, periodo).tempos[0]?.amostrasConclusao;
  assert.equal(amostras(3), 2);
  assert.equal(amostras(6), 4);
  assert.equal(amostras(12), 5);
  assert.equal(amostras(24), 6);
  assert.equal(amostras("abc"), 5);

  const tres = montarIndicadoresManutencaoHospitalar(itens, null, agora, null, 3);
  const vinteQuatro = montarIndicadoresManutencaoHospitalar(itens, null, agora, null, "24");
  assert.equal(tres.calor.setores.includes("CAPELA"), false);
  assert.equal(tres.calor.setores.includes("FARMÁCIA"), false);
  assert.equal(vinteQuatro.calor.setores.includes("FARMÁCIA"), true);
  assert.equal(vinteQuatro.calor.setores.includes("CAPELA"), false);
  assert.equal(tres.semanas.length, 12);
  assert.equal(vinteQuatro.semanas.length, 12);
  assert.equal(tres.semanas.at(-1)?.entradas, vinteQuatro.semanas.at(-1)?.entradas);

  const painel = montarPainelManutencaoHospitalar(itens, agora, null);
  assert.equal(painel.kpis.abertas, 1);
  assert.equal(painel.kpis.maisAntiga?.os, "aberta-velha");

  const link = new URL(hrefManutencaoHospitalar("indicadores", "REFRIGERAÇÃO", true, 6), "http://local");
  assert.equal(link.pathname, "/sala/manutencao-hospitalar/indicadores");
  assert.equal(link.searchParams.get("oficina"), "REFRIGERAÇÃO");
  assert.equal(link.searchParams.get("periodo"), "6");
  assert.equal(link.searchParams.get("demo"), "1");
  const painelLink = new URL(hrefManutencaoHospitalar("painel", null, false, 12), "http://local");
  assert.equal(painelLink.pathname, "/sala/manutencao-hospitalar");
  assert.equal(painelLink.searchParams.get("periodo"), "12");
  assert.equal(painelLink.searchParams.get("oficina"), null);
});
