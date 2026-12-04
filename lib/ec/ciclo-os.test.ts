import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import nodeOs from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { EMPTY_FILTERS } from "@/lib/pbi/filters";
import { closeDbForTests } from "@/lib/db/client";
import {
  aberturaNaJanelaOs,
  classeOsCiclo,
  contagemDoEquipamento,
  contarOsPorTag,
  equipamentoSubstituivel,
  inicioJanelaOs,
  rotuloJanelaOs,
} from "@/lib/ec/ciclo-os";
import { agoraFixtureSala, dadosFixtureSala } from "@/lib/ec/fixture-sala-drilldown";
import { montarSnapshotDeDados, parametrosOsCiclo } from "@/lib/ec/montar-snapshot";
import type { OsAnaliticoItem } from "@/lib/pbi/types";

const agora = new Date(2026, 5, 15, 10, 0, 0);

function os(parcial: { Tag: string; Abertura: string; TipoDeManutencao?: string; Tipo?: string }) {
  return {
    Tag: parcial.Tag,
    Abertura: parcial.Abertura,
    TipoDeManutencao: parcial.TipoDeManutencao ?? "",
    Tipo: parcial.Tipo ?? "",
  };
}

test("janela de 24 meses inclui o instante exato e exclui 1 segundo antes e depois de agora", () => {
  const limite = inicioJanelaOs(agora);
  assert.equal(limite.getFullYear(), 2024);
  assert.equal(limite.getMonth(), 5);
  assert.equal(limite.getDate(), 15);
  assert.equal(limite.getHours(), 10);
  assert.equal(aberturaNaJanelaOs(new Date(2024, 5, 15, 10, 0, 0), agora), true);
  assert.equal(aberturaNaJanelaOs(new Date(2024, 5, 15, 9, 59, 59), agora), false);
  assert.equal(aberturaNaJanelaOs(new Date(2026, 5, 15, 10, 0, 0), agora), true);
  assert.equal(aberturaNaJanelaOs(new Date(2026, 5, 15, 10, 0, 1), agora), false);
});

test("classifica corretiva, preventiva, calibração e segurança elétrica sem duplicar a regra", () => {
  assert.equal(classeOsCiclo(os({ Tag: "T", Abertura: "", TipoDeManutencao: "A - Corretiva" })), "corretiva");
  assert.equal(classeOsCiclo(os({ Tag: "T", Abertura: "", TipoDeManutencao: "", Tipo: "Compra de peça" })), "corretiva");
  assert.equal(classeOsCiclo(os({ Tag: "T", Abertura: "", TipoDeManutencao: "Preventiva" })), "preventiva");
  assert.equal(classeOsCiclo(os({ Tag: "T", Abertura: "", Tipo: "PREVENTIVA" })), "preventiva");
  assert.equal(classeOsCiclo(os({ Tag: "T", Abertura: "", TipoDeManutencao: "Calibração" })), "calibracao");
  assert.equal(classeOsCiclo(os({ Tag: "T", Abertura: "", TipoDeManutencao: "A - TSE" })), "segurancaEletrica");
});

test("conta só o que cai na janela e junta a tag sem acento", () => {
  const mapa = contarOsPorTag(
    [
      os({ Tag: "zzteste-1", Abertura: "15/06/2024 10:00:00", TipoDeManutencao: "A - Corretiva" }),
      os({ Tag: "ZZTESTE-1", Abertura: "15/06/2024 09:59:59", TipoDeManutencao: "A - Corretiva" }),
      os({ Tag: "ZZTESTE-1", Abertura: "15/06/2024 10:00:01", TipoDeManutencao: "Preventiva" }),
      os({ Tag: "ZZTESTE-1", Abertura: "15/06/2026 10:00:00", TipoDeManutencao: "Calibração" }),
      os({ Tag: "ZZTESTE-1", Abertura: "15/06/2026 10:00:01", TipoDeManutencao: "Segurança Elétrica" }),
      os({ Tag: "ZZTESTE-1", Abertura: "01/01/2025 08:00:00", Tipo: "Compra de peça" }),
      os({ Tag: "", Abertura: "01/01/2025 08:00:00", TipoDeManutencao: "Preventiva" }),
    ],
    agora,
  );
  const contagem = mapa.get("ZZTESTE-1");
  assert.ok(contagem);
  assert.equal(contagem.total, 4);
  assert.equal(contagem.corretivas, 2);
  assert.equal(contagem.preventivas, 1);
  assert.equal(contagem.calibracoes, 1);
  assert.equal(contagem.segurancaEletrica, 0);
});

test("só equipamento substituível recebe a contagem", () => {
  assert.equal(equipamentoSubstituivel("1.234,56"), true);
  assert.equal(equipamentoSubstituivel("0"), false);
  assert.equal(equipamentoSubstituivel("0,00"), false);
  assert.equal(equipamentoSubstituivel(""), false);
  const mapa = contarOsPorTag([os({ Tag: "ZZTESTE-1", Abertura: "01/01/2025 08:00:00" })], agora);
  assert.equal(contagemDoEquipamento("ZZTESTE-1", false, mapa), null);
  const vazia = contagemDoEquipamento("OUTRA", true, mapa);
  assert.deepEqual(vazia, { total: 0, corretivas: 0, preventivas: 0, calibracoes: 0, segurancaEletrica: 0 });
});

test("a consulta de OS do ciclo pede DoisAnosCorrente (Todos dá HTTP 500), separado da sala", () => {
  const params = parametrosOsCiclo({
    ...EMPTY_FILTERS,
    from: "2024-01-01",
    to: "2026-10-15",
    tipoManutencao: "Todos",
    somenteMedicos: true,
  });
  assert.equal(params.get("periodo"), "DoisAnosCorrente");
  assert.equal(params.get("qtdPorPagina"), "100000");
});

test("o snapshot marca substituível e aplica a janela móvel de 24 meses", () => {
  const dir = mkdtempSync(path.join(nodeOs.tmpdir(), "ciclo-os-"));
  const anterior = process.env.DATABASE_PATH;
  process.env.DATABASE_PATH = path.join(dir, "t.sqlite");
  closeDbForTests();
  try {
    const dados = dadosFixtureSala();
    const base = dados.equipamentos[0];
    assert.ok(base);
    dados.equipamentos = [
      {
        ...base,
        Tag: "ZZTESTE-SUB",
        Equipamento: "Monitor ZZTESTE",
        Setor: "UTI ZZTESTE",
        Status: "Ativo",
        ValorDeSubstituicao: "1000",
        ValorDeAquisicao: "",
        EndOfLife: "15/06/2027",
        EndOfService: "",
        DataDeAquisicao: "01/01/2020",
      },
      {
        ...base,
        Id: 99,
        Tag: "ZZTESTE-FIXO",
        Equipamento: "Bomba ZZTESTE",
        Setor: "UTI ZZTESTE",
        Status: "Ativo",
        ValorDeSubstituicao: "",
        ValorDeAquisicao: "500",
        EndOfLife: "15/06/2027",
        EndOfService: "",
        DataDeAquisicao: "01/01/2020",
      },
    ];
    dados.osParaCiclo = [
      { Tag: "zzteste-sub", Abertura: "15/10/2024 10:00:00", TipoDeManutencao: "A - Corretiva", Tipo: "" },
      { Tag: "ZZTESTE-SUB", Abertura: "15/10/2024 09:59:59", TipoDeManutencao: "A - Corretiva", Tipo: "" },
      { Tag: "ZZTESTE-FIXO", Abertura: "01/01/2025 10:00:00", TipoDeManutencao: "Preventiva", Tipo: "" },
    ] as OsAnaliticoItem[];
    const snap = montarSnapshotDeDados(dados, agoraFixtureSala());
    const itens = snap.ciclo.previsaoEol.flatMap((bucket) => bucket.itens);
    const sub = itens.find((item) => item.tag === "ZZTESTE-SUB");
    const fixo = itens.find((item) => item.tag === "ZZTESTE-FIXO");
    assert.equal(sub?.substituivel, true);
    assert.equal(sub?.os3Anos?.total, 1);
    assert.equal(sub?.os3Anos?.corretivas, 1);
    assert.equal(fixo?.substituivel, false);
    assert.equal(fixo?.os3Anos, null);

    dados.erroOsCiclo = "indisponível";
    dados.os = dados.osParaCiclo;
    const semHistorico = montarSnapshotDeDados(dados, agoraFixtureSala());
    const sem = semHistorico.ciclo.previsaoEol.flatMap((bucket) => bucket.itens).find((item) => item.tag === "ZZTESTE-SUB");
    assert.equal(sem?.os3Anos, null);
  } finally {
    closeDbForTests();
    if (anterior === undefined) delete process.env.DATABASE_PATH;
    else process.env.DATABASE_PATH = anterior;
    rmSync(dir, { recursive: true, force: true });
  }
});

after(() => {
  closeDbForTests();
});

test("formato real da API: tag HSJ-xxxxx e Abertura dd/MM/yyyy HH:mm contam > 0 na janela", () => {
  const agoraReal = new Date(2026, 11, 2, 22, 0, 0);
  const mapa = contarOsPorTag(
    [
      os({ Tag: "HSJ-00249", Abertura: "01/12/2026 02:21", TipoDeManutencao: "A - CORRETIVA ENGENHARIA CLÍNICA" }),
      os({ Tag: "HSJ-00249", Abertura: "03/12/2024 10:00", TipoDeManutencao: "A - PREVENTIVA EQUIPAMENTOS MÉDICOS" }),
      os({ Tag: "HSJ-00249", Abertura: "01/12/2024 23:59", TipoDeManutencao: "A - CALIBRAÇÃO DE EQUIPAMENTOS MÉDICOS" }),
      os({ Tag: "HSJ-00249", Abertura: "05/05/2025 08:00", TipoDeManutencao: "A - SEGURANÇA ELÉTRICA EQUIPAMENTOS MÉDICOS" }),
      os({ Tag: "HSJ-00249", Abertura: "05/06/2025 08:00", TipoDeManutencao: "A - MAN. EXTERNA ENGENHARIA CLÍNICA" }),
    ],
    agoraReal,
  );
  assert.deepEqual(mapa.get("HSJ-00249"), { total: 4, corretivas: 2, preventivas: 1, calibracoes: 0, segurancaEletrica: 1 });
  assert.ok((contagemDoEquipamento("hsj-00249", true, mapa)?.total ?? 0) > 0);
});

test("texto da contagem: singular com 1, plural nos demais, em todos os rótulos", async () => {
  const { textoOs3Anos } = await import("@/lib/ec/ciclo-visao");
  const um = textoOs3Anos({ total: 3, corretivas: 1, preventivas: 1, calibracoes: 1, segurancaEletrica: 0 });
  assert.equal(um, "OS 24 meses: 3 · 1 corretiva · 1 preventiva · 1 calibração · 0 seg. elétrica");
  const varios = textoOs3Anos({ total: 6, corretivas: 2, preventivas: 0, calibracoes: 3, segurancaEletrica: 1 }, 30);
  assert.equal(varios, "OS 30 meses: 6 · 2 corretivas · 0 preventivas · 3 calibrações · 1 seg. elétrica");
  assert.equal(textoOs3Anos(null), null);
});

test("contagemPt e rotuloJanelaOs", async () => {
  const { contagemPt } = await import("@/lib/ec/texto");
  assert.equal(contagemPt(1, "substituível", "substituíveis"), "1 substituível");
  assert.equal(contagemPt(0, "substituível", "substituíveis"), "0 substituíveis");
  assert.equal(contagemPt(2, "substituível", "substituíveis"), "2 substituíveis");
  assert.equal(rotuloJanelaOs(), "24 meses");
  assert.equal(rotuloJanelaOs(36), "36 meses");
  assert.equal(rotuloJanelaOs(Number.NaN), "24 meses");
});

test("o snapshot expõe a janela de OS (24 padrão, 36 quando informada)", () => {
  const dir = mkdtempSync(path.join(nodeOs.tmpdir(), "ciclo-os-j-"));
  const anterior = process.env.DATABASE_PATH;
  process.env.DATABASE_PATH = path.join(dir, "t.sqlite");
  closeDbForTests();
  try {
    const dados = dadosFixtureSala();
    assert.equal(montarSnapshotDeDados(dados, agoraFixtureSala()).ciclo.janelaOsMeses, 24);
    dados.janelaOsMeses = 36;
    assert.equal(montarSnapshotDeDados(dados, agoraFixtureSala()).ciclo.janelaOsMeses, 36);
  } finally {
    closeDbForTests();
    if (anterior === undefined) delete process.env.DATABASE_PATH;
    else process.env.DATABASE_PATH = anterior;
    rmSync(dir, { recursive: true, force: true });
  }
});
