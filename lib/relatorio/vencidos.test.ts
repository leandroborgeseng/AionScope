import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import Database from "better-sqlite3";
import { COOKIE_SESSAO_CONTRATOS, criarTokenSessao } from "@/lib/auth/contratos-sessao";
import { __setFetchWhatsAppParaTestes, digitosDestino } from "@/lib/bot/whatsapp/enviar";
import { closeDbForTests, getDb } from "@/lib/db/client";
import { __setFetchForTests } from "@/lib/pbi/client";
import { paredeSaoPaulo } from "@/lib/pbi/dates";
import type { CronogramaItem, EquipamentoItem } from "@/lib/pbi/types";
import { runSchedulerTick } from "@/lib/pbi/scheduler";
import { classificar, diasDesdeProxima, type RelatorioVencidos } from "@/lib/relatorio/vencidos-fonte";
import { chaveSlot } from "@/lib/relatorio/vencidos-horario";
import { LIMITE_WHATSAPP, TEXTO_EM_DIA, montarPartes } from "@/lib/relatorio/vencidos-texto";
import { executarRelatorioVencidos, reservarSlot } from "@/lib/relatorio/vencidos-envio";
import { montarPrevia } from "@/lib/relatorio/vencidos-leitura";
import * as previa from "../../app/api/cadastros/relatorio-vencidos/previa/route";

const TERCA_09_BRT = new Date("2026-12-01T12:00:00.000Z");
const DESTINO = "+5511900001234";
const OUTRO = "+5511988887777";
const URL_PREVIA = "http://local/api/cadastros/relatorio-vencidos/previa";

const envAntes = { ...process.env };
let dir = "";
let dbPath = "";

describe("relatório semanal de vencidos", { concurrency: 1 }, () => {

before(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "relatorio-vencidos-"));
  dbPath = path.join(dir, "teste.sqlite");
  process.env.DATABASE_PATH = dbPath;
  closeDbForTests();
});

after(() => {
  closeDbForTests();
  __setFetchWhatsAppParaTestes(null);
  __setFetchForTests(null);
  process.env = envAntes;
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  process.env = { ...envAntes, DATABASE_PATH: dbPath };
  delete process.env.RELATORIO_VENCIDOS_ATIVO;
  delete process.env.RELATORIO_VENCIDOS_DESTINO;
  delete process.env.AIONSCOPE_WHATSAPP_URL;
  delete process.env.AIONSCOPE_WHATSAPP_TOKEN;
  process.env.CONTRATOS_ADMIN_PASSWORD = "senha-ficticia-de-teste";
  process.env.SESSION_SECRET = "s".repeat(40);
  __setFetchWhatsAppParaTestes(null);
  __setFetchForTests(null);
  getDb().exec("DELETE FROM relatorio_vencidos_envio; DELETE FROM pbi_cache;");
});

function plano(parcial: Partial<CronogramaItem>): CronogramaItem {
  return {
    Empresa: "",
    CentroDeCusto: "",
    Setor: "UTI ZZTESTE",
    Equipamento: "Bomba ZZ",
    Fabricante: "",
    Modelo: "",
    Tag: "ZZ-1001",
    PlanoDeManutencao: "PLANO ZZ",
    TipoDeManutencao: "A - MANUTENÇÃO DE EQUIPAMENTOS",
    DataDaUltima: "",
    ProximaRealizacao: "",
    Perioridicade: "",
    Observacao: "",
    ...parcial,
  };
}

function equipamento(parcial: Partial<EquipamentoItem> & Pick<EquipamentoItem, "Tag" | "Equipamento" | "Setor">): EquipamentoItem {
  return {
    Id: 1,
    NSerie: "",
    Patrimonio: "",
    Modelo: "",
    Fabricante: "",
    Criticidade: "",
    Prioridade: "",
    Cliente: "",
    GrupoDeSetores: "",
    CentroDeCusto: "",
    DataDeAquisicao: "",
    ValorDeAquisicao: "",
    ValorDeSubstituicao: "",
    DataDeFabricacao: "",
    "DataDeInstalação": "",
    "DataDeInativação": "",
    DataDeGarantia: "",
    DataDeGarantiaEstendida: "",
    RegistroAnvisa: "",
    ValidadeDoRegistroAnvisa: "",
    Situacao: "",
    Status: "ATIVO",
    EndOfLife: "",
    EndOfService: "",
    Fornecedor: "",
    GarantiaExterna: "",
    DataDeCadastro: "",
    ...parcial,
  };
}

function cenario() {
  const parque = [
    equipamento({ Tag: "ZZ-1001", Patrimonio: "PAT-ZZ-1001", Equipamento: "Bomba ZZ", Setor: "UTI ZZTESTE" }),
    equipamento({ Tag: "ZZ-1002", Patrimonio: "PAT-ZZ-1002", Equipamento: "Monitor ZZ", Setor: "UTI ZZTESTE" }),
    equipamento({ Tag: "ZZ-2001", Patrimonio: "PAT-ZZ-2001", Equipamento: "Foco ZZ", Setor: "CC ZZTESTE" }),
    equipamento({ Tag: "ZZ-3001", Patrimonio: "PAT-ZZ-3001", Equipamento: "Mesa ZZ", Setor: "CC ZZTESTE" }),
    equipamento({ Tag: "ZZ-3002", Patrimonio: "PAT-ZZ-3002", Equipamento: "Bisturi ZZ", Setor: "UTI ZZTESTE" }),
    equipamento({ Tag: "ZZ-4001", Patrimonio: "PAT-ZZ-4001", Equipamento: "Desfibrilador ZZ", Setor: "UTI ZZTESTE" }),
    equipamento({
      Tag: "ZZ-5001",
      Patrimonio: "PAT-ZZ-5001",
      Equipamento: "Autoclave ZZ",
      Setor: "UTI ZZTESTE",
      Status: "INATIVO",
      "DataDeInativação": "01/01/2020",
    }),
  ];
  const refrigeracao = plano({
    Tag: "ZZ-6001",
    Equipamento: "Chiller ZZ",
    Setor: "UTI ZZTESTE",
    TipoDeManutencao: "A - MANUTENÇÃO DE EQUIPAMENTOS",
    ProximaRealizacao: "01/01/2020",
  }) as CronogramaItem & { Oficina: string };
  refrigeracao.Oficina = "REFRIGERAÇÃO";
  const planos = [
    plano({
      Tag: "ZZ-1001",
      Equipamento: "Bomba ZZ",
      Setor: "UTI ZZTESTE",
      TipoDeManutencao: "A - MANUTENÇÃO DE EQUIPAMENTOS",
      ProximaRealizacao: "01/10/2026",
    }),
    plano({
      Tag: "ZZ-1002",
      Equipamento: "Monitor ZZ",
      Setor: "UTI ZZTESTE",
      TipoDeManutencao: "A - SEGURANÇA ELÉTRICA",
      ProximaRealizacao: "15/11/2026",
    }),
    plano({
      Tag: "ZZ-2001",
      Equipamento: "Foco ZZ",
      Setor: "CC ZZTESTE",
      TipoDeManutencao: "A - CALIBRAÇÃO DE EQUIPAMENTOS MÉDICOS",
      ProximaRealizacao: "05/11/2026",
    }),
    plano({
      Tag: "ZZ-3002",
      Equipamento: "Bisturi ZZ",
      Setor: "UTI ZZTESTE",
      TipoDeManutencao: "A - MANUTENÇÃO DE EQUIPAMENTOS",
      ProximaRealizacao: "",
      DataDaUltima: "",
      Perioridicade: "",
    }),
    plano({
      Tag: "ZZ-4001",
      Equipamento: "Desfibrilador ZZ",
      Setor: "UTI ZZTESTE",
      ProximaRealizacao: "15/03/2027",
    }),
    refrigeracao,
  ];
  return { parque, planos };
}

function gravarCopia(resource: string, data: unknown) {
  const agora = Date.now();
  getDb()
    .prepare(
      `INSERT INTO pbi_cache (
         cache_key, resource, query, payload, fetched_at, last_attempt_at, last_error_at, last_access_at
       ) VALUES (?, ?, 'dataInicio=2026-01-01T00:00:00&dataFim=2027-12-31T23:59:59', ?, ?, ?, NULL, ?)`,
    )
    .run(`${resource}:zz-relatorio`, resource, JSON.stringify({ data }), agora, agora, agora);
}

function gravarCenario() {
  const { parque, planos } = cenario();
  gravarCopia("equipamentos", parque);
  gravarCopia("cronograma", planos);
  gravarCopia("os-analitico", [
    {
      OS: "9001",
      Tag: "ZZ-3001",
      Equipamento: "Mesa ZZ",
      Setor: "CC ZZTESTE",
      TipoDeManutencao: "Preventiva",
      Abertura: "01/01/2020",
      SituacaoDaOS: "Aberta",
    },
  ]);
}

function linhasEnvio() {
  return getDb().prepare("SELECT * FROM relatorio_vencidos_envio").all() as Array<{
    slot: string;
    partes: number;
    status: string;
    erro: string | null;
    telefone_mascarado: string;
    tentativas: number;
  }>;
}

function ligarEnvio() {
  process.env.RELATORIO_VENCIDOS_ATIVO = "true";
  process.env.RELATORIO_VENCIDOS_DESTINO = DESTINO;
  process.env.AIONSCOPE_WHATSAPP_URL = "https://whatsapp.exemplo.test/messages";
  process.env.AIONSCOPE_WHATSAPP_TOKEN = "token-ficticio-zzteste";
}

test("terça 09:00 em America/Sao_Paulo, inclusive o instante UTC", () => {
  assert.equal(chaveSlot(TERCA_09_BRT), "2026-12-01");
  assert.equal(chaveSlot(new Date("2026-12-01T12:59:59.000Z")), "2026-12-01");
  assert.equal(chaveSlot(new Date("2026-12-01T11:59:00.000Z")), null);
  assert.equal(chaveSlot(new Date("2026-12-01T13:00:00.000Z")), null);
  assert.equal(chaveSlot(new Date("2026-12-01T09:00:00.000Z")), null);
  assert.equal(chaveSlot(new Date("2026-12-02T12:00:00.000Z")), null);
  assert.equal(chaveSlot(new Date("2026-11-30T12:00:00.000Z")), null);
  const relogio = paredeSaoPaulo(TERCA_09_BRT);
  assert.equal(diasDesdeProxima("10/2026", relogio), 30);
});

test("monta preventiva, TSE e calibração vencidas de todos os setores e o bloco fora do cronograma", () => {
  const { parque, planos } = cenario();
  const relatorio = classificar(parque, planos, TERCA_09_BRT);
  assert.deepEqual(
    relatorio.vencidos.map((item) => `${item.setor}|${item.patrimonio}|${item.tipo}|${item.dias}`),
    [
      "CC ZZTESTE|PAT-ZZ-2001|Calibração|26",
      "UTI ZZTESTE|PAT-ZZ-1001|Preventiva|61",
      "UTI ZZTESTE|PAT-ZZ-1002|TSE|16",
    ],
  );
  assert.deepEqual(
    relatorio.fora.map((item) => `${item.patrimonio}|${item.motivo}`),
    ["PAT-ZZ-3001|sem plano", "PAT-ZZ-3002|sem data"],
  );
  assert.equal(JSON.stringify(relatorio).includes("PAT-ZZ-4001"), false);
  assert.equal(JSON.stringify(relatorio).includes("PAT-ZZ-5001"), false);
  assert.equal(JSON.stringify(relatorio).includes("ZZ-6001"), false);
  assert.equal(JSON.stringify(relatorio).includes("Chiller ZZ"), false);
  assert.equal(JSON.stringify(relatorio).includes("9001"), false);

  const [texto] = montarPartes(relatorio, TERCA_09_BRT);
  assert.equal(
    texto,
    [
      "Bom dia.",
      "",
      "🛠️ *MANUTENÇÕES VENCIDAS — SEMANA 01/12*",
      "",
      "*Total geral: 3*",
      "",
      "▪️ *CC ZZTESTE (1)*",
      "• PAT-ZZ-2001, Foco ZZ, Calibração — *26 dias de atraso*",
      "",
      "▪️ *UTI ZZTESTE (2)*",
      "• PAT-ZZ-1001, Bomba ZZ, Preventiva — *61 dias de atraso*",
      "• PAT-ZZ-1002, Monitor ZZ, TSE — *16 dias de atraso*",
      "",
      "▪️ *FORA DO CRONOGRAMA (2)*",
      "• PAT-ZZ-3001, Mesa ZZ, CC ZZTESTE — sem plano",
      "• PAT-ZZ-3002, Bisturi ZZ, UTI ZZTESTE — sem data",
    ].join("\n"),
  );
});

test("lista vazia diz que está em dia e a mensagem longa parte sem cortar item", () => {
  const [vazio] = montarPartes({ vencidos: [], fora: [] }, TERCA_09_BRT);
  assert.match(vazio, /Bom dia\./);
  assert.match(vazio, /🛠️ \*MANUTENÇÕES VENCIDAS — SEMANA 01\/12\*/);
  assert.match(vazio, /\*Total geral: 0\*/);
  assert.equal(vazio.includes(TEXTO_EM_DIA), true);
  assert.equal(vazio.includes("Parte"), false);
  assert.equal(vazio.includes("FORA DO CRONOGRAMA"), false);

  const vencidos = Array.from({ length: 80 }, (_, i) => ({
    setor: i < 40 ? "UTI ZZTESTE" : "CC ZZTESTE",
    patrimonio: `PAT-ZZ-${String(i).padStart(4, "0")}`,
    equipamento: "Bomba de infusao sintetica ZZTESTE com nome longo",
    tipo: "Preventiva" as const,
    dias: 80 - i,
  }));
  const relatorio: RelatorioVencidos = {
    vencidos,
    fora: [{ setor: "UTI ZZTESTE", patrimonio: "PAT-ZZ-9000", equipamento: "Mesa ZZ", motivo: "sem plano" }],
  };
  const limite = 420;
  const partes = montarPartes(relatorio, TERCA_09_BRT, limite);
  assert.ok(partes.length > 1);
  const n = partes.length;
  const vistas = new Map<string, number>();
  partes.forEach((parte, indice) => {
    assert.ok(parte.length <= limite, `parte ${indice + 1} tem ${parte.length}`);
    assert.match(parte, new RegExp(`\\*Parte ${indice + 1}/${n}\\*`));
    const linhas = parte.split("\n");
    for (let i = 0; i < linhas.length; i++) {
      const linha = linhas[i]!;
      if (!linha.startsWith("▪️")) continue;
      const seguinte = linhas.slice(i + 1).find((item) => item.startsWith("•") || item.startsWith("▪️"));
      assert.equal(seguinte?.startsWith("•"), true, linha);
    }
    for (const linha of linhas) {
      if (!linha.startsWith("•")) continue;
      vistas.set(linha, (vistas.get(linha) ?? 0) + 1);
    }
  });
  for (const item of [...vencidos, ...relatorio.fora]) {
    const achadas = [...vistas.keys()].filter((linha) => linha.includes(item.patrimonio));
    assert.equal(achadas.length, 1, item.patrimonio);
    assert.equal(vistas.get(achadas[0]!), 1);
  }
  const real = montarPartes(relatorio, TERCA_09_BRT);
  assert.ok(real.length > 1);
  for (const parte of real) assert.ok(parte.length <= LIMITE_WHATSAPP);
});

test("M-3: cada continuação repete o cabeçalho do setor", () => {
  const vencidos = Array.from({ length: 8 }, (_, i) => ({
    setor: "UTI ZZTESTE",
    patrimonio: `PAT-ZZ-${i}`,
    equipamento: "Bomba de infusao ZZ",
    tipo: "Preventiva" as const,
    dias: 12,
  }));
  const partes = montarPartes({ vencidos, fora: [] }, TERCA_09_BRT, 360);
  assert.ok(partes.length > 1);
  for (let i = 1; i < partes.length; i++) {
    const linhas = partes[i]!.split("\n");
    const indice = linhas.findIndex((linha) => linha.startsWith("*Parte"));
    const seguinte = linhas.slice(indice + 1).find((linha) => linha.trim() !== "");
    assert.equal(seguinte, "▪️ *UTI ZZTESTE* (cont.)");
  }
  assert.equal(partes[0]?.includes("(cont.)"), false);
});

test("B-2: linha maior que 4096 é quebrada e nenhuma parte passa do limite", () => {
  const nome = `${"Ω".repeat(2000)}😀${"Ω".repeat(3000)}`;
  const partes = montarPartes(
    {
      vencidos: [
        { setor: "UTI ZZTESTE", patrimonio: "PAT-ZZ-1", equipamento: nome, tipo: "Preventiva", dias: 4 },
      ],
      fora: [],
    },
    TERCA_09_BRT,
  );
  assert.ok(partes.length > 1);
  let omegas = 0;
  let emojis = 0;
  for (const parte of partes) {
    assert.ok(parte.length <= LIMITE_WHATSAPP, String(parte.length));
    for (let i = 0; i < parte.length; i++) {
      const codigo = parte.charCodeAt(i);
      const alto = codigo >= 0xd800 && codigo <= 0xdbff;
      const baixo = codigo >= 0xdc00 && codigo <= 0xdfff;
      if (alto) {
        const par = parte.charCodeAt(i + 1);
        assert.ok(par >= 0xdc00 && par <= 0xdfff);
        i += 1;
      } else {
        assert.equal(baixo, false);
      }
    }
    omegas += parte.split("Ω").length - 1;
    emojis += parte.split("😀").length - 1;
  }
  assert.equal(omegas, 5000);
  assert.equal(emojis, 1);
});

test("flag desligada não envia e não grava", async () => {
  gravarCenario();
  const chamadas: string[] = [];
  const enviar = async (destino: string) => {
    chamadas.push(destino);
    return { ok: true as const };
  };
  for (const valor of [undefined, "false", "FALSE", "0", "1", ""]) {
    if (valor === undefined) delete process.env.RELATORIO_VENCIDOS_ATIVO;
    else process.env.RELATORIO_VENCIDOS_ATIVO = valor;
    process.env.RELATORIO_VENCIDOS_DESTINO = DESTINO;
    const resultado = await executarRelatorioVencidos({ agora: TERCA_09_BRT, enviar, destino: OUTRO });
    assert.equal(resultado.enviou, false);
    if (!resultado.enviou) assert.equal(resultado.motivo, "desligado");
  }
  assert.equal(chamadas.length, 0);
  assert.equal(linhasEnvio().length, 0);
});

test("M-2: a flag só liga com exatamente true", async () => {
  gravarCenario();
  const chamadas: string[] = [];
  const enviar = async (destino: string) => {
    chamadas.push(destino);
    return { ok: true as const };
  };
  for (const valor of ["TRUE", "True", " true", " true ", "yes", "1", "false"]) {
    process.env.RELATORIO_VENCIDOS_ATIVO = valor;
    process.env.RELATORIO_VENCIDOS_DESTINO = DESTINO;
    const resultado = await executarRelatorioVencidos({ agora: TERCA_09_BRT, enviar, destino: OUTRO });
    assert.equal(resultado.enviou, false, valor);
    if (!resultado.enviou) assert.equal(resultado.motivo, "desligado", valor);
  }
  process.env.RELATORIO_VENCIDOS_ATIVO = "true";
  const ligado = await executarRelatorioVencidos({ agora: TERCA_09_BRT, enviar, destino: OUTRO });
  assert.equal(ligado.enviou, true);
  assert.equal(chamadas.length, 1);
});

test("B-3: destino que não é celular BR com DDD não envia e a auditoria não guarda o número", async () => {
  gravarCenario();
  ligarEnvio();
  const chamadas: string[] = [];
  const enviar = async (destino: string) => {
    chamadas.push(destino);
    return { ok: true as const };
  };
  const invalidos = ["12345678", "08001234567", "abc", "551133334444", "11900001234", "+5511900001234,+5511988887777"];
  for (const ruim of invalidos) {
    getDb().prepare("DELETE FROM relatorio_vencidos_envio").run();
    process.env.RELATORIO_VENCIDOS_DESTINO = ruim;
    const resultado = await executarRelatorioVencidos({ agora: TERCA_09_BRT, enviar, destino: OUTRO });
    assert.equal(resultado.enviou, false, ruim);
    if (!resultado.enviou) assert.equal(resultado.motivo, "sem_destino", ruim);
    const linha = linhasEnvio()[0];
    assert.equal(linha?.status, "erro", ruim);
    assert.equal(linha?.telefone_mascarado, "***-****-****", ruim);
    assert.equal(/\d/.test(linha?.erro ?? "x"), false, ruim);
    assert.match(linha?.erro ?? "", /inválido/);
    const bruto = JSON.stringify(linhasEnvio());
    assert.equal(bruto.includes(ruim), false, ruim);
    const digitos = ruim.replace(/\D/g, "");
    if (digitos.length >= 4) assert.equal(bruto.includes(digitos), false, ruim);
  }
  assert.equal(chamadas.length, 0);
});

test("só envia para RELATORIO_VENCIDOS_DESTINO", async () => {
  gravarCenario();
  ligarEnvio();
  const corpos: Array<{ to?: string }> = [];
  __setFetchWhatsAppParaTestes(async (_url, init) => {
    corpos.push(JSON.parse(String(init?.body)) as { to?: string });
    return new Response("{}", { status: 200 });
  });
  const resultado = await executarRelatorioVencidos({ agora: TERCA_09_BRT, destino: OUTRO });
  assert.equal(resultado.enviou, true);
  assert.equal(corpos.length, 1);
  assert.equal(corpos[0]?.to, digitosDestino(DESTINO));
  assert.equal(JSON.stringify(corpos).includes(digitosDestino(OUTRO)), false);
  assert.equal(JSON.stringify(linhasEnvio()).includes(digitosDestino(DESTINO)), false);
  assert.equal(JSON.stringify(linhasEnvio()).includes(digitosDestino(OUTRO)), false);
});

test("duas execuções no mesmo slot enviam uma vez, e o reinício não repete", async () => {
  gravarCenario();
  ligarEnvio();
  const chamadas: string[] = [];
  const enviar = async (destino: string) => {
    chamadas.push(destino);
    await new Promise((resolver) => setTimeout(resolver, 30));
    return { ok: true as const };
  };
  const dupla = await Promise.all([
    executarRelatorioVencidos({ agora: TERCA_09_BRT, enviar, destino: OUTRO }),
    executarRelatorioVencidos({ agora: TERCA_09_BRT, enviar, destino: OUTRO }),
  ]);
  assert.equal(dupla.filter((item) => item.enviou).length, 1);
  assert.equal(dupla.filter((item) => !item.enviou && item.motivo === "slot_ocupado").length, 1);
  assert.deepEqual(chamadas, [DESTINO]);
  const deNovo = await executarRelatorioVencidos({ agora: TERCA_09_BRT, enviar, destino: OUTRO });
  assert.equal(deNovo.enviou, false);
  if (!deNovo.enviou) assert.equal(deNovo.motivo, "slot_ocupado");
  assert.deepEqual(chamadas, [DESTINO]);
  assert.equal(linhasEnvio().length, 1);

  assert.equal(reservarSlot("2026-12-08", "***-****-1234", TERCA_09_BRT), true);
  const outra = new Database(dbPath);
  assert.throws(() =>
    outra
      .prepare(
        `INSERT INTO relatorio_vencidos_envio (slot, criado_em, partes, status, telefone_mascarado)
         VALUES ('2026-12-08', ?, 0, 'reservado', '***-****-7777')`,
      )
      .run(TERCA_09_BRT.toISOString()),
  );
  outra.close();
});

test("M-1: erro e reserva órfã tentam de novo; enviado e reserva recente não", async () => {
  gravarCenario();
  ligarEnvio();
  let falhas = 1;
  const chamadas: string[] = [];
  const enviar = async (destino: string) => {
    chamadas.push(destino);
    if (falhas > 0) {
      falhas -= 1;
      return { ok: false as const, erro: "rede" };
    }
    return { ok: true as const };
  };
  const primeira = await executarRelatorioVencidos({ agora: TERCA_09_BRT, enviar, destino: OUTRO });
  assert.equal(primeira.enviou, false);
  if (!primeira.enviou) assert.equal(primeira.motivo, "erro");
  assert.equal(linhasEnvio()[0]?.status, "erro");
  assert.equal(linhasEnvio()[0]?.tentativas, 1);

  const segunda = await executarRelatorioVencidos({ agora: TERCA_09_BRT, enviar, destino: OUTRO });
  assert.equal(segunda.enviou, true);
  assert.equal(chamadas.length, 2);
  assert.equal(linhasEnvio()[0]?.status, "enviado");
  assert.equal(linhasEnvio()[0]?.tentativas, 2);

  const terceira = await executarRelatorioVencidos({ agora: TERCA_09_BRT, enviar, destino: OUTRO });
  assert.equal(terceira.enviou, false);
  if (!terceira.enviou) assert.equal(terceira.motivo, "slot_ocupado");
  assert.equal(chamadas.length, 2);

  getDb()
    .prepare(
      `UPDATE relatorio_vencidos_envio
       SET status = 'reservado', atualizado_em = ?, tentativas = 1, partes = 0
       WHERE slot = '2026-12-01'`,
    )
    .run(new Date(TERCA_09_BRT.getTime() - 3 * 60 * 1000).toISOString());
  const orfa = await executarRelatorioVencidos({ agora: TERCA_09_BRT, enviar, destino: OUTRO });
  assert.equal(orfa.enviou, true);
  assert.equal(chamadas.length, 3);
  assert.equal(linhasEnvio()[0]?.tentativas, 2);
  assert.equal(linhasEnvio()[0]?.status, "enviado");

  getDb()
    .prepare(
      `UPDATE relatorio_vencidos_envio
       SET status = 'reservado', atualizado_em = ?, tentativas = 1
       WHERE slot = '2026-12-01'`,
    )
    .run(TERCA_09_BRT.toISOString());
  const recente = await executarRelatorioVencidos({ agora: TERCA_09_BRT, enviar, destino: OUTRO });
  assert.equal(recente.enviou, false);
  if (!recente.enviou) assert.equal(recente.motivo, "slot_ocupado");
  assert.equal(chamadas.length, 3);

  getDb()
    .prepare(
      `UPDATE relatorio_vencidos_envio
       SET status = 'erro', tentativas = 3, atualizado_em = ?
       WHERE slot = '2026-12-01'`,
    )
    .run(TERCA_09_BRT.toISOString());
  const teto = await executarRelatorioVencidos({ agora: TERCA_09_BRT, enviar, destino: OUTRO });
  assert.equal(teto.enviou, false);
  if (!teto.enviou) assert.equal(teto.motivo, "slot_ocupado");
  assert.equal(chamadas.length, 3);
  assert.equal(linhasEnvio()[0]?.tentativas, 3);
});

test("B-6: partes grava o que foi enviado, não o total planejado", async () => {
  const nome = "Bomba de infusao sintetica ZZTESTE com nome longo";
  const parque = [];
  const planos = [];
  for (let i = 0; i < 80; i++) {
    const tag = `ZZ-${String(i).padStart(4, "0")}`;
    parque.push(equipamento({ Tag: tag, Patrimonio: `PAT-${tag}`, Equipamento: nome, Setor: "UTI ZZTESTE" }));
    planos.push(plano({ Tag: tag, Equipamento: nome, Setor: "UTI ZZTESTE", ProximaRealizacao: "01/10/2026" }));
  }
  gravarCopia("equipamentos", parque);
  gravarCopia("cronograma", planos);
  ligarEnvio();
  const previa = montarPrevia(TERCA_09_BRT);
  assert.equal(previa.ok, true);
  if (!previa.ok) return;
  assert.ok(previa.partes.length > 1);
  let enviadas = 0;
  const resultado = await executarRelatorioVencidos({
    agora: TERCA_09_BRT,
    destino: OUTRO,
    enviar: async () => {
      enviadas += 1;
      if (enviadas === 1) return { ok: true as const };
      return { ok: false as const, erro: "caiu na segunda" };
    },
  });
  assert.equal(resultado.enviou, false);
  assert.equal(linhasEnvio()[0]?.status, "erro");
  assert.equal(linhasEnvio()[0]?.partes, 1);
  assert.notEqual(linhasEnvio()[0]?.partes, previa.partes.length);
});

test("auditoria guarda o telefone mascarado e o erro sem o número", async () => {
  gravarCenario();
  ligarEnvio();
  const enviar = async () => ({ ok: false as const, erro: `recusou ${DESTINO}` });
  const resultado = await executarRelatorioVencidos({ agora: TERCA_09_BRT, enviar, destino: OUTRO });
  assert.equal(resultado.enviou, false);
  const linhas = linhasEnvio();
  assert.equal(linhas.length, 1);
  assert.equal(linhas[0]?.slot, "2026-12-01");
  assert.equal(linhas[0]?.status, "erro");
  assert.equal(linhas[0]?.telefone_mascarado, "***-****-1234");
  assert.equal(linhas[0]?.partes, 0);
  const bruto = JSON.stringify(linhas);
  assert.equal(bruto.includes(digitosDestino(DESTINO)), false);
  assert.equal(bruto.includes(DESTINO), false);
  assert.equal(bruto.includes("11900001234"), false);
});

test("prévia de admin não envia, não audita e não marca o slot", async () => {
  gravarCenario();
  ligarEnvio();
  let fetches = 0;
  __setFetchWhatsAppParaTestes(async () => {
    fetches += 1;
    return new Response("{}", { status: 200 });
  });
  const anonima = await previa.GET(new Request(URL_PREVIA));
  assert.equal(anonima.status, 401);
  const cookie = `${COOKIE_SESSAO_CONTRATOS}=${criarTokenSessao()}`;
  const resposta = await previa.GET(new Request(URL_PREVIA, { headers: { cookie } }));
  assert.equal(resposta.status, 200);
  const json = (await resposta.json()) as { ok: boolean; partes: string[]; total: number; fora: number };
  assert.equal(json.ok, true);
  assert.match(json.partes[0] ?? "", /MANUTENÇÕES VENCIDAS/);
  assert.match(json.partes[0] ?? "", /PAT-ZZ-1001/);
  assert.equal(fetches, 0);
  assert.equal(linhasEnvio().length, 0);
  assert.equal((await previa.POST()).status, 405);

  const enviado = await executarRelatorioVencidos({ agora: TERCA_09_BRT, destino: OUTRO });
  assert.equal(enviado.enviou, true);
  assert.equal(fetches, 1);
});

test("B-5: a prévia informa o estado do slot e não o altera", async () => {
  gravarCenario();
  const antes = montarPrevia(TERCA_09_BRT);
  assert.equal(antes.ok, true);
  if (antes.ok) {
    assert.equal(antes.estado.slot, "2026-12-01");
    assert.equal(antes.estado.situacao, "ausente");
    assert.equal(antes.estado.tentativas, 0);
  }
  assert.equal(linhasEnvio().length, 0);

  getDb()
    .prepare(
      `INSERT INTO relatorio_vencidos_envio
         (slot, criado_em, atualizado_em, partes, status, erro, telefone_mascarado, tentativas)
       VALUES ('2026-12-01', '2026-12-01T12:00:00.000Z', '2026-12-01T12:00:00.000Z', 2, 'enviado', NULL, '***-****-1234', 1)`,
    )
    .run();
  const foto = JSON.stringify(linhasEnvio());
  const depois = montarPrevia(TERCA_09_BRT);
  assert.equal(depois.ok, true);
  if (depois.ok) {
    assert.equal(depois.estado.situacao, "enviado");
    assert.equal(depois.estado.tentativas, 1);
    assert.match(depois.partes[0] ?? "", /MANUTENÇÕES VENCIDAS/);
  }
  assert.equal(JSON.stringify(linhasEnvio()), foto);

  const cookie = `${COOKIE_SESSAO_CONTRATOS}=${criarTokenSessao()}`;
  const resposta = await previa.GET(new Request(URL_PREVIA, { headers: { cookie } }));
  assert.equal(resposta.status, 200);
  const json = (await resposta.json()) as { estado?: { situacao?: string } };
  assert.ok(json.estado?.situacao);
  assert.equal(JSON.stringify(linhasEnvio()), foto);
});

test("sem cópia do cronograma não envia e não marca o slot", async () => {
  ligarEnvio();
  const chamadas: string[] = [];
  const resultado = await executarRelatorioVencidos({
    agora: TERCA_09_BRT,
    destino: OUTRO,
    enviar: async (destino) => {
      chamadas.push(destino);
      return { ok: true };
    },
  });
  assert.equal(resultado.enviou, false);
  if (!resultado.enviou) assert.equal(resultado.motivo, "copia");
  assert.equal(chamadas.length, 0);
  assert.equal(linhasEnvio().length, 0);
  const cookie = `${COOKIE_SESSAO_CONTRATOS}=${criarTokenSessao()}`;
  const resposta = await previa.GET(new Request(URL_PREVIA, { headers: { cookie } }));
  assert.equal(resposta.status, 503);
  assert.equal(linhasEnvio().length, 0);
});

test("o tick do agendador do PBI dispara na terça 09:00 BRT e não repete o slot", async () => {
  gravarCenario();
  ligarEnvio();
  for (const chave of Object.keys(process.env)) {
    if (chave.startsWith("PBI_TOKEN")) delete process.env[chave];
  }
  __setFetchForTests(async () => new Response("[]", { status: 200 }));
  const corpos: string[] = [];
  __setFetchWhatsAppParaTestes(async (_url, init) => {
    corpos.push(String(init?.body));
    return new Response("{}", { status: 200 });
  });
  await runSchedulerTick(TERCA_09_BRT);
  assert.equal(corpos.length, 1);
  assert.equal(JSON.parse(corpos[0]!).to, digitosDestino(DESTINO));
  await runSchedulerTick(TERCA_09_BRT);
  await runSchedulerTick(new Date("2026-12-01T09:00:00.000Z"));
  await runSchedulerTick(new Date("2026-12-02T12:00:00.000Z"));
  assert.equal(corpos.length, 1);
  assert.equal(linhasEnvio().length, 1);
  assert.equal(linhasEnvio()[0]?.telefone_mascarado, "***-****-1234");
});
test("modelo: envia o modelo primeiro com o resumo e depois as partes em texto", async () => {
  gravarCenario();
  ligarEnvio();
  process.env.RELATORIO_VENCIDOS_MODELO = "relatorio_vencidos_semanal";
  const ordem: Array<{ tipo: string; corpo: unknown }> = [];
  __setFetchWhatsAppParaTestes(async (_url, init) => {
    const corpo = JSON.parse(String(init?.body)) as { type: string };
    ordem.push({ tipo: corpo.type, corpo });
    return new Response("{}", { status: 200 });
  });
  const resultado = await executarRelatorioVencidos({ agora: TERCA_09_BRT });
  assert.equal(resultado.enviou, true);
  assert.equal(ordem[0]?.tipo, "template");
  assert.deepEqual(ordem[0]?.corpo, {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: digitosDestino(DESTINO),
    type: "template",
    template: {
      name: "relatorio_vencidos_semanal",
      language: { code: "pt_BR" },
      components: [{ type: "body", parameters: [{ type: "text", text: "3 manutenções vencidas — semana de 01/12" }] }],
    },
  });
  assert.ok(ordem.length >= 2);
  for (const item of ordem.slice(1)) assert.equal(item.tipo, "text");
  assert.equal(linhasEnvio()[0]?.status, "enviado");
  assert.equal(linhasEnvio()[0]?.erro, null);
});

test("modelo: idioma vem de RELATORIO_VENCIDOS_MODELO_IDIOMA", async () => {
  gravarCenario();
  ligarEnvio();
  process.env.RELATORIO_VENCIDOS_MODELO = "relatorio_vencidos_semanal";
  process.env.RELATORIO_VENCIDOS_MODELO_IDIOMA = "en_US";
  const idiomas: string[] = [];
  __setFetchWhatsAppParaTestes(async (_url, init) => {
    const corpo = JSON.parse(String(init?.body)) as { type: string; template?: { language: { code: string } } };
    if (corpo.type === "template") idiomas.push(corpo.template?.language.code ?? "");
    return new Response("{}", { status: 200 });
  });
  await executarRelatorioVencidos({ agora: TERCA_09_BRT });
  assert.deepEqual(idiomas, ["en_US"]);
});

test("modelo: texto recusado depois do modelo fica na auditoria e não tenta de novo", async () => {
  gravarCenario();
  ligarEnvio();
  process.env.RELATORIO_VENCIDOS_MODELO = "relatorio_vencidos_semanal";
  const tipos: string[] = [];
  __setFetchWhatsAppParaTestes(async (_url, init) => {
    const corpo = JSON.parse(String(init?.body)) as { type: string };
    tipos.push(corpo.type);
    if (corpo.type === "text") {
      return new Response(JSON.stringify({ error: { code: 131047 } }), { status: 400 });
    }
    return new Response("{}", { status: 200 });
  });
  const primeira = await executarRelatorioVencidos({ agora: TERCA_09_BRT });
  assert.equal(primeira.enviou, true);
  assert.deepEqual(tipos, ["template", "text"]);
  const linha = linhasEnvio()[0];
  assert.equal(linha?.status, "enviado");
  assert.match(linha?.erro ?? "", /texto recusado após o modelo/);
  assert.equal(linha?.partes, 0);

  const segunda = await executarRelatorioVencidos({ agora: TERCA_09_BRT });
  assert.equal(segunda.enviou, false);
  if (!segunda.enviou) assert.equal(segunda.motivo, "slot_ocupado");
  assert.deepEqual(tipos, ["template", "text"]);
});

test("modelo recusado: slot em erro, sem texto, e pode tentar de novo até o teto", async () => {
  gravarCenario();
  ligarEnvio();
  process.env.RELATORIO_VENCIDOS_MODELO = "relatorio_vencidos_semanal";
  const tipos: string[] = [];
  __setFetchWhatsAppParaTestes(async (_url, init) => {
    const corpo = JSON.parse(String(init?.body)) as { type: string };
    tipos.push(corpo.type);
    return new Response("{}", { status: 400 });
  });
  const resultado = await executarRelatorioVencidos({ agora: TERCA_09_BRT });
  assert.equal(resultado.enviou, false);
  assert.deepEqual(tipos, ["template"]);
  assert.equal(linhasEnvio()[0]?.status, "erro");
  assert.match(linhasEnvio()[0]?.erro ?? "", /^modelo: /);
});

test("sem modelo configurado: só texto, como antes", async () => {
  gravarCenario();
  ligarEnvio();
  delete process.env.RELATORIO_VENCIDOS_MODELO;
  const tipos: string[] = [];
  __setFetchWhatsAppParaTestes(async (_url, init) => {
    tipos.push((JSON.parse(String(init?.body)) as { type: string }).type);
    return new Response("{}", { status: 200 });
  });
  const resultado = await executarRelatorioVencidos({ agora: TERCA_09_BRT });
  assert.equal(resultado.enviou, true);
  assert.deepEqual(tipos, ["text"]);
});

});
