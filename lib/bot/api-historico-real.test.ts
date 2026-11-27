/**
 * Aceite com o formato REAL da cópia de produção (setores NOME - CÓDIGO,
 * ProximaRealizacao 01/12/2026 e código 202611…, Custo "0,00").
 * O QA do PR 36 usou fixture ZZ-* e escondeu a janela curta do cronograma.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { closeDbForTests, getDb } from "@/lib/db/client";
import { BOT_TOKEN_ENV } from "@/lib/bot/api/token";
import { resetLimiteApi } from "@/lib/bot/api/limite";
import { resetRecusaAuth } from "@/lib/bot/api/recusa";
import { AVISO_ANO_FORA, AVISO_CUSTO_PARCIAL } from "@/lib/bot/api/historico";
import { aplicarAcao, criarUsuario } from "@/lib/bot/usuarios";
import * as osLista from "../../app/api/bot/v1/os/route";
import * as porSetor from "../../app/api/bot/v1/os/por-setor/route";
import * as historico from "../../app/api/bot/v1/os/historico/route";
import * as calibracao from "../../app/api/bot/v1/calibracao/route";
import * as cronograma from "../../app/api/bot/v1/cronograma/route";
import * as equipamento from "../../app/api/bot/v1/equipamentos/[tag]/route";

const TOKEN = "token-ficticio-real-copia-0123456789ab";
const SETOR = "CENTRO CIRÚRGICO - 10A";
const AMB = "CENTRO CIRÚRGICO AMBULATORIAL - 97";
const FARMACIA = "FARMÁCIA SATÉLITE CENTRO CIRÚRGICO - 17B";
const CME = "CENTRAL DE MATERIAIS E ESTERILIZAÇÃO - 19";
const TOMO = "TOMOGRAFIA SJH - 205";
const TEL_GEST = "+55 11 90000-0301";

let dir = "";
const envAntes = { ...process.env };

before(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "bot-real-"));
  process.env.DATABASE_PATH = path.join(dir, "teste.sqlite");
  closeDbForTests();
});

after(() => {
  closeDbForTests();
  process.env = envAntes;
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  process.env[BOT_TOKEN_ENV] = TOKEN;
  resetLimiteApi();
  resetRecusaAuth();
  getDb().exec(
    "DELETE FROM bot_api_auditoria; DELETE FROM bot_usuario_setor; DELETE FROM bot_usuario; DELETE FROM pbi_cache; DELETE FROM bot_setor_apelido;",
  );
  getDb()
    .prepare("INSERT INTO bot_setor_apelido (apelido, nome) VALUES ('CC', 'Centro Cirúrgico'), ('CME', 'CENTRAL DE MATERIAIS E ESTERILIZAÇÃO')")
    .run();
});

function pedido(rota: string, telefone = TEL_GEST) {
  const headers = new Headers();
  headers.set("authorization", `Bearer ${TOKEN}`);
  headers.set("x-bot-telefone", telefone);
  return new Request(`http://local${rota}`, { headers });
}

function pessoaGestao() {
  const criado = criarUsuario({ nome: "Gestão cópia real", papel: "Manutenção", telefone: TEL_GEST, setor: "ZZ" });
  assert.equal(criado.ok, true);
  if (!criado.ok) return "";
  assert.equal(aplicarAcao(criado.data.id, { acao: "aprovar", papel: "Manutenção" }).ok, true);
  return criado.data.id;
}

function gravar(resource: string, query: string, data: unknown, fetchedAt = Date.now() - 30_000) {
  getDb()
    .prepare(
      `INSERT INTO pbi_cache (
         cache_key, resource, query, payload, fetched_at, last_attempt_at, last_error_at, last_access_at
       ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`,
    )
    .run(`${resource}:${query}`, resource, query, JSON.stringify({ data, total: (data as unknown[]).length }), fetchedAt, fetchedAt, fetchedAt);
}

function plano(parcial: Record<string, string>) {
  return {
    Empresa: "HOSPITAL E MATERNIDADE SÃO JOAQUIM",
    CentroDeCusto: "HSJ - HOSPITAL SÃO JOAQUIM",
    Setor: SETOR,
    Equipamento: "APARELHO DE GLICOSIMETRIA",
    Fabricante: "",
    Modelo: "",
    Tag: "HSJ-02932",
    PlanoDeManutencao: "PREVENTIVA CENTRO CIRÚRGICO",
    TipoDeManutencao: "A - PREVENTIVA EQUIPAMENTOS MÉDICOS",
    DataDaUltima: "",
    ProximaRealizacao: "01/12/2026",
    Perioridicade: "1 Ano(S)",
    Observacao: "",
    ...parcial,
  };
}

function equip(parcial: Record<string, string>) {
  return {
    Tag: "HSJ-02932",
    Equipamento: "APARELHO DE GLICOSIMETRIA",
    Modelo: "",
    Fabricante: "",
    Setor: SETOR,
    Patrimonio: "",
    ...parcial,
  };
}

function osItem(parcial: Record<string, unknown>) {
  return {
    CodigoSerialOS: 1000,
    OS: "202600001",
    SituacaoDaOS: "Fechada",
    Tipo: "INT",
    TipoDeManutencao: "CORRETIVA",
    Prioridade: "Média",
    Oficina: "ENGENHARIA CLÍNICA",
    Tag: "HSJ-02406",
    Equipamento: "ARCO CIRÚRGICO",
    Modelo: "CIOS SELECT VA 21 II",
    Fabricante: "",
    Setor: SETOR,
    CentroDeCusto: "",
    Patrimonio: "",
    NumeroDeSerie: "",
    Abertura: "23/09/2026 10:00",
    Fechamento: "23/09/2026 18:00",
    DataDaSolucao: "",
    DataDoAtendimento: "",
    DataLimiteDoAtendimento: "",
    DataLimiteDaSolucao: "",
    Requisitante: "",
    TecnicoResolvedor: "",
    Responsavel: "",
    Ocorrencia: "",
    Causa: "DESGASTE NATURAL",
    Servico: "",
    Pendencia: "",
    ObservacaoDaOS: "",
    JustificativaEncerramento: "",
    Custo: "               0,00",
    ...parcial,
  };
}

function popularCopiaReal() {
  gravar(
    "cronograma",
    "dataInicio=2026-11-01T00:00:00&dataFim=2026-11-27T23:59:59",
    [
      plano({
        Tag: "HSJ-03154",
        Setor: TOMO,
        Equipamento: "DESFIBRILADOR",
        TipoDeManutencao: "A - PREVENTIVA EQUIPAMENTOS MÉDICOS",
        PlanoDeManutencao: "PREVENTIVA TOMOGRAFIA",
        ProximaRealizacao: "202611138",
      }),
    ],
    Date.now() - 10_000,
  );
  gravar(
    "cronograma",
    "dataInicio=2025-09-27T00:00:00&dataFim=2026-11-27T23:59:59&listaEmpresaId=2",
    [
      plano({
        Tag: "HSJ-03154",
        Setor: TOMO,
        Equipamento: "DESFIBRILADOR",
        TipoDeManutencao: "A - PREVENTIVA EQUIPAMENTOS MÉDICOS",
        PlanoDeManutencao: "PREVENTIVA TOMOGRAFIA",
        ProximaRealizacao: "202611138",
      }),
      plano({
        Tag: "HSJ-99999",
        Setor: FARMACIA,
        Equipamento: "REFRIGERADOR",
        TipoDeManutencao: "A - CALIBRAÇÃO DE EQUIPAMENTOS MÉDICOS",
        PlanoDeManutencao: "PREVENTIVA FARMACIA A/B/D",
        ProximaRealizacao: "202610800",
      }),
    ],
    Date.now() - 5_000,
  );
  gravar(
    "cronograma",
    "dataInicio=2026-01-01T00:00:00&dataFim=2027-12-31T23:59:59&listaEmpresaId=2",
    [
      plano({ Tag: "HSJ-02932", Equipamento: "APARELHO DE GLICOSIMETRIA", ProximaRealizacao: "01/12/2026" }),
      plano({
        Tag: "HSJ-00746",
        Equipamento: "MESA CIRÚRGICA ELÉTRICA",
        TipoDeManutencao: "A - PREVENTIVA EQUIPAMENTOS MÉDICOS",
        ProximaRealizacao: "01/12/2026",
      }),
      plano({
        Tag: "HSJ-00746",
        Equipamento: "MESA CIRÚRGICA ELÉTRICA",
        TipoDeManutencao: "A - CALIBRAÇÃO DE EQUIPAMENTOS MÉDICOS",
        PlanoDeManutencao: "CALIBRAÇÃO CENTRO CIRÚRGICO",
        ProximaRealizacao: "01/12/2026",
      }),
      plano({
        Tag: "HSJ-03154",
        Setor: TOMO,
        Equipamento: "DESFIBRILADOR",
        TipoDeManutencao: "A - PREVENTIVA EQUIPAMENTOS MÉDICOS",
        PlanoDeManutencao: "PREVENTIVA TOMOGRAFIA",
        ProximaRealizacao: "202611138",
      }),
      plano({
        Tag: "HSJ-04000",
        Setor: CME,
        Equipamento: "AUTOCLAVE",
        TipoDeManutencao: "A - CALIBRAÇÃO DE EQUIPAMENTOS MÉDICOS",
        PlanoDeManutencao: "CALIBRAÇÃO CME",
        ProximaRealizacao: "15/12/2026",
      }),
      plano({
        Tag: "HSJ-05000",
        Setor: AMB,
        Equipamento: "FOCO CIRÚRGICO",
        TipoDeManutencao: "A - PREVENTIVA EQUIPAMENTOS MÉDICOS",
        ProximaRealizacao: "01/12/2026",
      }),
    ],
    Date.now() - 20_000,
  );
  gravar("equipamentos", "apenasAtivos=false&listaEmpresaId=2", [
    equip({ Tag: "HSJ-02932", Equipamento: "APARELHO DE GLICOSIMETRIA" }),
    equip({ Tag: "HSJ-00746", Equipamento: "MESA CIRÚRGICA ELÉTRICA" }),
    equip({ Tag: "HSJ-00408", Equipamento: "ENDOSCÓPIO" }),
    equip({ Tag: "HSJ-02406", Equipamento: "ARCO CIRÚRGICO", Modelo: "CIOS SELECT VA 21 II" }),
    equip({ Tag: "HSJ-03154", Setor: TOMO, Equipamento: "DESFIBRILADOR" }),
    equip({ Tag: "HSJ-04000", Setor: CME, Equipamento: "AUTOCLAVE" }),
    equip({ Tag: "HSJ-05000", Setor: AMB, Equipamento: "FOCO CIRÚRGICO" }),
    equip({ Tag: "HSJ-99999", Setor: FARMACIA, Equipamento: "REFRIGERADOR" }),
  ]);
  gravar("os-analitico", "periodo=DoisAnosAtuais&qtdPorPagina=100000&tipoManutencao=Todos", [
    osItem({
      OS: "202600101",
      CodigoSerialOS: 101,
      Tag: "HSJ-02406",
      Equipamento: "ARCO CIRÚRGICO",
      Modelo: "CIOS SELECT VA 21 II",
      Abertura: "23/09/2026 10:00",
      Causa: "DESGASTE NATURAL",
      Custo: "               0,00",
    }),
    osItem({
      OS: "202600102",
      CodigoSerialOS: 102,
      Tag: "HSJ-02406",
      Equipamento: "ARCO CIRÚRGICO",
      Modelo: "CIOS SELECT VA 21 II",
      Abertura: "01/03/2026 08:00",
      Causa: "ERRO OPERACIONAL/MAU USO",
      Custo: "             150,00",
    }),
    osItem({
      OS: "202600103",
      CodigoSerialOS: 103,
      Tag: "HSJ-00204",
      Equipamento: "MESA CIRÚRGICA ELÉTRICA",
      Modelo: "SEM MODELO",
      Abertura: "16/08/2026 09:00",
      Causa: "DESGASTE NATURAL",
      Custo: "               0,00",
    }),
    osItem({
      OS: "202600104",
      CodigoSerialOS: 104,
      Tag: "",
      Equipamento: "",
      Modelo: "",
      Abertura: "26/11/2026 11:00",
      Causa: "SOLICITAÇÃO DO USUÁRIO",
      Custo: "               6,75",
    }),
    osItem({
      OS: "202500199",
      CodigoSerialOS: 199,
      Tag: "HSJ-02406",
      Abertura: "10/12/2025 10:00",
      Fechamento: "11/12/2025 10:00",
      Causa: "DESGASTE NATURAL",
    }),
    osItem({
      OS: "202600201",
      CodigoSerialOS: 201,
      Setor: CME,
      Tag: "HSJ-04000",
      Equipamento: "AUTOCLAVE",
      SituacaoDaOS: "Fechada",
      Abertura: "02/02/2026 10:00",
      Fechamento: "03/02/2026 10:00",
      TipoDeManutencao: "A - CORRETIVA ENGENHARIA CLÍNICA",
    }),
    osItem({
      OS: "202600202",
      CodigoSerialOS: 202,
      Setor: CME,
      Tag: "",
      Equipamento: "PORTA",
      Oficina: "OFICINA GERAL",
      SituacaoDaOS: "Aberta",
      Fechamento: "",
      Abertura: "20/11/2026 10:00",
      TipoDeManutencao: "CORRETIVA",
    }),
  ]);
}

test("a cópia ano+próximo alimenta datas do CC e da CME; a do mês não esconde o plano de dezembro", async () => {
  pessoaGestao();
  popularCopiaReal();

  const cc = (await (await cronograma.GET(pedido(`/api/bot/v1/cronograma?setor=${encodeURIComponent(SETOR)}`))).json()) as {
    ok: boolean;
    total: number;
    equipamentos: Array<{ tag: string; preventiva: { proxima: string | null }; calibracao: { proxima: string | null } }>;
  };
  assert.equal(cc.ok, true);
  const porTag = Object.fromEntries(cc.equipamentos.map((item) => [item.tag, item]));
  assert.ok(porTag["HSJ-02932"]);
  assert.notEqual(porTag["HSJ-02932"]!.preventiva.proxima, null);
  assert.ok(String(porTag["HSJ-02932"]!.preventiva.proxima).includes("2026"));
  assert.notEqual(porTag["HSJ-00746"]!.preventiva.proxima, null);
  assert.equal(porTag["HSJ-00408"]!.preventiva.proxima, null);

  const tomo = (await (await cronograma.GET(pedido(`/api/bot/v1/cronograma?setor=${encodeURIComponent(TOMO)}`))).json()) as {
    equipamentos: Array<{ tag: string; preventiva: { proxima: string | null } }>;
  };
  const hsj3154 = tomo.equipamentos.find((item) => item.tag === "HSJ-03154");
  assert.ok(hsj3154);
  assert.notEqual(hsj3154!.preventiva.proxima, null);

  const fichaRes = await equipamento.GET(pedido("/api/bot/v1/equipamentos/HSJ-02932"), {
    params: Promise.resolve({ tag: "HSJ-02932" }),
  });
  assert.equal(fichaRes.status, 200);
  const ficha = (await fichaRes.json()) as {
    equipamento: { tag: string };
    preventiva: { proxima: string | null };
    proximaPreventiva: { mes: string; plano: string } | null;
  };
  assert.equal(ficha.equipamento.tag, "HSJ-02932");
  assert.notEqual(ficha.preventiva.proxima, null);
  assert.notEqual(ficha.proximaPreventiva, null);

  const calibCme = (await (await calibracao.GET(pedido("/api/bot/v1/calibracao?setor=CME&ano=2026"))).json()) as {
    status: string;
    setor: string;
    equipamentos: Array<{ tag: string }>;
    meses: unknown[];
  };
  assert.equal(calibCme.status, "ok");
  assert.equal(calibCme.setor, CME);
  assert.ok(calibCme.equipamentos.some((item) => item.tag === "HSJ-04000"));
  assert.ok(calibCme.meses.length > 0);
});

test("CC e CME nas quatro rotas: 10A e 97, sem a Farmácia 17B; CME sem OS aberta EC devolve 200", async () => {
  pessoaGestao();
  popularCopiaReal();

  for (const rota of [
    `/api/bot/v1/cronograma?setor=CC`,
    `/api/bot/v1/calibracao?setor=CC`,
    `/api/bot/v1/os?abertas=1&setor=CC`,
    `/api/bot/v1/os/por-setor?abertas=1&tipo=corretiva&setor=CC`,
  ]) {
    const res = await (rota.includes("cronograma")
      ? cronograma.GET(pedido(rota))
      : rota.includes("calibracao")
        ? calibracao.GET(pedido(rota))
        : rota.includes("por-setor")
          ? porSetor.GET(pedido(rota))
          : osLista.GET(pedido(rota)));
    const json = (await res.json()) as { status: string; candidatos: Array<{ setor: string }> };
    assert.equal(json.status, "ambiguo", rota);
    assert.deepEqual(
      json.candidatos.map((item) => item.setor),
      [SETOR, AMB],
      rota,
    );
  }

  const cmeOs = await osLista.GET(pedido(`/api/bot/v1/os?abertas=1&setor=CME`));
  assert.equal(cmeOs.status, 200);
  const cmeOsJson = (await cmeOs.json()) as { ok: boolean; status?: string; itens: unknown[]; resumo?: { total: number } };
  assert.equal(cmeOsJson.ok, true);
  assert.notEqual(cmeOsJson.status, "nao_encontrado");
  assert.equal(cmeOsJson.resumo?.total ?? cmeOsJson.itens.length, 0);

  const vista = await porSetor.GET(pedido(`/api/bot/v1/os/por-setor?abertas=1&tipo=corretiva&setor=${encodeURIComponent(CME)}`));
  assert.equal(vista.status, 200);
  const vistaJson = (await vista.json()) as { ok: boolean; status?: string; total: number; setores: unknown[] };
  assert.equal(vistaJson.ok, true);
  assert.notEqual(vistaJson.status, "nao_encontrado");
  assert.equal(vistaJson.total, 0);
});

test("histórico do CC em 2026: ranking, sem TAG, mau uso da Sala e aviso de custo parcial", async () => {
  pessoaGestao();
  popularCopiaReal();

  const res = await historico.GET(pedido(`/api/bot/v1/os/historico?setor=${encodeURIComponent(SETOR)}&ano=2026`));
  assert.equal(res.status, 200);
  const json = (await res.json()) as {
    ok: boolean;
    status: string;
    setor: string;
    ano: number;
    ranking: Array<{ tag: string; equipamento: string; modelo: string | null; quantidade: number; ultimaOs: string }>;
    semTag: { quantidade: number; ultimaOs: string | null };
    mauUso: { criterio: string; total: number; semTag: number; porEquipamento: Array<{ tag: string; quantidade: number }> };
    custo: { total: number; osComCusto: number; osNoPeriodo: number; aviso: string };
    recorte: { disponivelDe: string; avisoAnoFora: string | null };
  };
  assert.equal(json.ok, true);
  assert.equal(json.status, "ok");
  assert.equal(json.setor, SETOR);
  assert.equal(json.ano, 2026);
  assert.deepEqual(
    json.ranking.map((item) => ({ tag: item.tag, quantidade: item.quantidade })),
    [
      { tag: "HSJ-02406", quantidade: 2 },
      { tag: "HSJ-00204", quantidade: 1 },
    ],
  );
  assert.equal(json.ranking[0]!.equipamento, "ARCO CIRÚRGICO");
  assert.equal(json.ranking[0]!.modelo, "CIOS SELECT VA 21 II");
  assert.equal(json.ranking[0]!.ultimaOs, "2026-09-23");
  assert.equal(json.semTag.quantidade, 1);
  assert.equal(json.semTag.ultimaOs, "2026-11-26");
  assert.ok(json.mauUso.criterio.includes("Sala"));
  assert.equal(json.mauUso.total, 1);
  assert.equal(json.mauUso.porEquipamento[0]?.tag, "HSJ-02406");
  assert.equal(json.custo.osNoPeriodo, 4);
  assert.equal(json.custo.osComCusto, 2);
  assert.equal(json.custo.total, 156.75);
  assert.equal(json.custo.aviso, AVISO_CUSTO_PARCIAL);
  assert.equal(json.recorte.disponivelDe, "2025-01-01");
  assert.equal(json.recorte.avisoAnoFora, null);

  const fora = (await (await historico.GET(pedido(`/api/bot/v1/os/historico?setor=${encodeURIComponent(SETOR)}&ano=2024`))).json()) as {
    recorte: { avisoAnoFora: string | null };
    ranking: unknown[];
  };
  assert.equal(fora.recorte.avisoAnoFora, AVISO_ANO_FORA);
  assert.deepEqual(fora.ranking, []);
});
