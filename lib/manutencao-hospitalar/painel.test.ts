import assert from "node:assert/strict";
import test from "node:test";
import { format, subDays } from "date-fns";
import { isOficinaEngenhariaClinica, isOficinaManutencaoHospitalar } from "@/lib/pbi/oficina-ec";
import {
  AVISO_FONTE_MH,
  classificarPrioridade,
  isOsAbertaPorSituacao,
  montarPainelManutencaoHospitalar,
  prazoDiasPrioridade,
  type OsMhFonte,
} from "./agregar";
import { carregarManutencaoHospitalar } from "./carregar";
import { osDemoManutencaoHospitalar } from "./demo";

const agora = new Date(2026, 11, 15, 15, 0, 0);

function abertura(dias: number) {
  return format(subDays(agora, dias), "dd/MM/yyyy HH:mm");
}

function os(parcial: Partial<OsMhFonte> & Pick<OsMhFonte, "OS">): OsMhFonte {
  return {
    Oficina: "REFRIGERAÇÃO",
    Setor: "UTI",
    Prioridade: "NORMAL",
    TecnicoResolvedor: "Ana Ribeiro",
    Abertura: abertura(0),
    SituacaoDaOS: "Aberta",
    ...parcial,
  };
}

test("predial entra na manutenção hospitalar e a EC fica de fora", () => {
  for (const nome of [
    "REFRIGERAÇÃO",
    "TAPEÇARIA",
    "TELAS MOSQUITEIRAS",
    "CIVIL/ OBRAS",
    "HOTELARIA",
    "PREVENTIVAS (MANUTENÇÃO)",
    "OFICINA GERAL",
    "ANTECIPAÇÃO DOS SERVIÇOS (MANUTENÇÃO)",
  ]) {
    assert.equal(isOficinaManutencaoHospitalar(nome), true, nome);
    assert.equal(isOficinaEngenhariaClinica(nome), false, nome);
  }
  assert.equal(isOficinaManutencaoHospitalar("ENGENHARIA CLÍNICA"), false);
  assert.equal(isOficinaManutencaoHospitalar("CALIBRAÇÃO DE EQUIPAMENTOS"), false);
  assert.equal(isOficinaManutencaoHospitalar(""), false);
  assert.equal(isOficinaManutencaoHospitalar(null), false);
});

test("aberta só pela SituacaoDaOS", () => {
  assert.equal(isOsAbertaPorSituacao("Aberta"), true);
  assert.equal(isOsAbertaPorSituacao("ABERTA"), true);
  assert.equal(isOsAbertaPorSituacao("Aguardando peça"), true);
  assert.equal(isOsAbertaPorSituacao("Em andamento"), true);
  assert.equal(isOsAbertaPorSituacao("Pendente"), true);
  assert.equal(isOsAbertaPorSituacao("Fechada"), false);
  assert.equal(isOsAbertaPorSituacao("Cancelada"), false);
  assert.equal(isOsAbertaPorSituacao("Encerrada"), false);
  assert.equal(isOsAbertaPorSituacao("Concluída"), false);
  assert.equal(isOsAbertaPorSituacao(""), false);
});

test("prazo por prioridade: Alta 2, Média 7, Normal 15, Baixa 30", () => {
  assert.equal(classificarPrioridade("ALTA (MÁX. 2HS)"), "alta");
  assert.equal(classificarPrioridade("ALTO (MÁX. 4HS)"), "alta");
  assert.equal(classificarPrioridade("MÉDIA (MÁX. 12 HS)"), "media");
  assert.equal(classificarPrioridade("NORMAL"), "normal");
  assert.equal(classificarPrioridade("BAIXA (MÁX. 72HS)"), "baixa");
  assert.equal(classificarPrioridade(""), "indefinida");
  assert.equal(classificarPrioridade("IMEDIATA"), "indefinida");
  assert.equal(prazoDiasPrioridade("alta"), 2);
  assert.equal(prazoDiasPrioridade("media"), 7);
  assert.equal(prazoDiasPrioridade("normal"), 15);
  assert.equal(prazoDiasPrioridade("baixa"), 30);
  assert.equal(prazoDiasPrioridade("indefinida"), 15);
});

test("atraso, médias, faixas e tops", () => {
  const painel = montarPainelManutencaoHospitalar(
    [
      os({ OS: "1", Prioridade: "ALTA (MÁX. 2HS)", Abertura: abertura(2) }),
      os({ OS: "2", Prioridade: "ALTA (MÁX. 2HS)", Abertura: abertura(3), Setor: "CME" }),
      os({ OS: "3", Prioridade: "ALTO (MÁX. 4HS)", Abertura: abertura(10) }),
      os({ OS: "4", Prioridade: "MÉDIA (MÁX. 12 HS)", Abertura: abertura(7) }),
      os({ OS: "5", Prioridade: "MÉDIA (MÁX. 12 HS)", Abertura: abertura(8) }),
      os({ OS: "6", Prioridade: "NORMAL", Abertura: abertura(15) }),
      os({ OS: "7", Prioridade: "NORMAL", Abertura: abertura(16), Setor: "COPA" }),
      os({ OS: "8", Prioridade: "NORMAL", Abertura: abertura(40) }),
      os({ OS: "9", Prioridade: "BAIXA (MÁX. 72HS)", Abertura: abertura(30) }),
      os({ OS: "10", Prioridade: "BAIXA (MÁX. 72HS)", Abertura: abertura(31) }),
      os({ OS: "11", Prioridade: "", Abertura: abertura(16), TecnicoResolvedor: "   " }),
      os({ OS: "12", Oficina: "ENGENHARIA CLÍNICA", Prioridade: "ALTA (MÁX. 2HS)", Abertura: abertura(80) }),
      os({ OS: "13", SituacaoDaOS: "Fechada", Abertura: abertura(90) }),
      os({ OS: "14", SituacaoDaOS: "Cancelada", Abertura: abertura(70) }),
      os({ OS: "15", SituacaoDaOS: "Aguardando peça", Prioridade: "ALTA (MÁX. 2HS)", Abertura: abertura(5) }),
      os({ OS: "16", Abertura: "", Prioridade: "NORMAL" }),
      os({ OS: "17", Oficina: "TAPEÇARIA", Prioridade: "NORMAL", Abertura: abertura(0), TecnicoResolvedor: "Bruno Alves" }),
      ...Array.from({ length: 8 }, (_, i) =>
        os({
          OS: String(100 + i),
          Prioridade: "ALTA (MÁX. 2HS)",
          Abertura: abertura(20 + i),
          TecnicoResolvedor: "Carla Nunes",
        }),
      ),
    ],
    agora,
  );

  assert.equal(painel.kpis.abertas, 22);
  assert.equal(painel.oficinas.some((oficina) => oficina.nome.includes("CLÍNICA")), false);
  assert.equal(painel.faixas[0]?.partes.find((parte) => parte.faixa === "normal")?.total != null, true);
  assert.equal(painel.altaAtrasadas.some((linha) => linha.os === "1"), false);
  assert.equal(painel.altaAtrasadas[0]?.os, "107");
  assert.equal(painel.altaAtrasadas.length, 10);
  assert.ok(painel.altaAtrasadasTotal > 10);
  assert.equal(painel.normais.map((linha) => linha.os).includes("8"), true);
  assert.equal(painel.normais[0]?.os, "8");
  assert.equal(painel.normais.some((linha) => linha.os === "6"), true);
  assert.equal(painel.normais.some((linha) => linha.faixa !== "normal"), false);
  assert.equal(painel.kpis.maisAntiga?.os, "8");
  assert.equal(painel.kpis.idadeMediaDias != null, true);
  const faixa = Object.fromEntries(painel.faixas.map((item) => [item.id, item.total]));
  assert.ok((faixa["0-7"] ?? 0) > 0);
  assert.ok((faixa["60+"] ?? 0) >= 0);
  const semTecnico = painel.tecnicos.find((item) => item.tecnico === "Sem técnico");
  assert.ok(semTecnico);
  assert.equal(semTecnico?.atrasadas, 1);
  assert.equal(painel.altaAtrasadas.some((linha) => linha.os === "12"), false);
  assert.equal(painel.normais.some((linha) => linha.os === "11"), false);
});

test("filtro de oficina por query, com e sem acento", () => {
  const itens = [
    os({ OS: "1", Oficina: "REFRIGERAÇÃO", Abertura: abertura(3) }),
    os({ OS: "2", Oficina: "TAPEÇARIA", Abertura: abertura(4) }),
    os({ OS: "3", Oficina: "HOTELARIA", Abertura: abertura(1) }),
  ];
  const frio = montarPainelManutencaoHospitalar(itens, agora, "refrigeracao");
  assert.equal(frio.oficinaSelecionada, "REFRIGERAÇÃO");
  assert.equal(frio.kpis.abertas, 1);
  assert.deepEqual(
    frio.oficinas.map((oficina) => [oficina.nome, oficina.abertas]),
    [
      ["HOTELARIA", 1],
      ["REFRIGERAÇÃO", 1],
      ["TAPEÇARIA", 1],
    ],
  );
  const ausente = montarPainelManutencaoHospitalar(itens, agora, "marcenaria");
  assert.equal(ausente.oficinaAusente, true);
  assert.equal(ausente.kpis.abertas, 0);
  assert.equal(ausente.oficinas.length, 3);
});

test("faixas de idade nas bordas", () => {
  const dias = [0, 7, 8, 15, 16, 30, 31, 60, 61];
  const painel = montarPainelManutencaoHospitalar(
    dias.map((dia, i) => os({ OS: String(i + 1), Abertura: abertura(dia) })),
    agora,
  );
  const totais = painel.faixas.map((faixa) => faixa.total);
  assert.deepEqual(totais, [2, 2, 2, 2, 1]);
});

test("demo preenche a TV e deixa a EC de fora", () => {
  const painel = montarPainelManutencaoHospitalar(osDemoManutencaoHospitalar(agora), agora, null);
  assert.equal(painel.altaAtrasadas.length, 10);
  assert.equal(painel.normais.length, 10);
  assert.ok(painel.tecnicos.length > 7);
  assert.ok(painel.faixas.every((faixa) => faixa.total > 0));
  assert.equal(painel.oficinas.some((oficina) => oficina.nome.includes("CLÍNICA")), false);
  assert.equal(painel.maisAntigas.length, 10);
  assert.ok(painel.oficinas.every((oficina) => oficina.abertas > 0));
  const todas = [
    ...painel.altaAtrasadas,
    ...painel.normais,
  ];
  assert.equal(todas.some((linha) => linha.os === "999000001"), false);
  assert.equal(painel.kpis.abertas > 20, true);
});

test("fonte indisponível não quebra e não vaza o nome do token", async () => {
  const estourou = await carregarManutencaoHospitalar(agora, async () => {
    throw new Error("Token ausente (PBI_TOKEN_OS)");
  });
  assert.equal(estourou.itens.length, 0);
  assert.equal(estourou.aviso, AVISO_FONTE_MH);
  assert.equal(JSON.stringify(estourou).includes("PBI_TOKEN"), false);

  const falha = await carregarManutencaoHospitalar(agora, async () => ({
    ok: false,
    status: 502,
    message: "Token ausente (PBI_TOKEN_OS). Configure o .env.local.",
  }));
  assert.equal(falha.aviso, AVISO_FONTE_MH);
  assert.equal(JSON.stringify(falha).includes("PBI_TOKEN"), false);

  let periodo = "";
  let quantidade = "";
  const ok = await carregarManutencaoHospitalar(agora, async (resource, params) => {
    if (resource === "os-analitico") {
      periodo = params.get("periodo") ?? "";
      quantidade = params.get("qtdPorPagina") ?? "";
    }
    return { ok: true, data: [], cachedAt: "2026-12-15T15:00:00.000Z" };
  });
  assert.equal(ok.aviso, null);
  assert.equal(ok.cronograma?.length, 0);
  assert.equal(periodo, "DoisAnosAtuais");
  assert.equal(quantidade, "100000");
  assert.equal(ok.atualizadoEm, "2026-12-15T15:00:00.000Z");
});
