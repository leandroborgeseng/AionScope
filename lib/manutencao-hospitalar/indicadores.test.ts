import assert from "node:assert/strict";
import test from "node:test";
import { format, subDays } from "date-fns";
import type { CronogramaItem } from "@/lib/pbi/types";
import type { OsMhFonte } from "./agregar";
import {
  META_ATENDIMENTO_HORAS,
  META_CONCLUSAO_DIAS,
  ehAguardandoMaterial,
  ehPreventivaPredial,
  montarIndicadoresManutencaoHospitalar,
} from "./indicadores";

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
});

test("tempo médio, reincidência, material e backlog", () => {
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
  assert.equal(painel.reincidencias.some((item) => item.setor === "UTI" && item.quantidade === 3), true);
  assert.equal(painel.reincidencias.some((item) => item.oficina.includes("CLÍNICA")), false);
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
