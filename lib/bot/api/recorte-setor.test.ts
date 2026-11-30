/**
 * R1: vencido e fora do cronograma só para Gestão e Manutenção.
 * Diretoria entra no recorte do setor. Fixture sintética da UTI INFANTIL - 8.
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
import { aplicarAcao, criarUsuario } from "@/lib/bot/usuarios";
import { PAPEIS_BOT_ENV } from "@/lib/bot/papeis";
import * as cronograma from "../../../app/api/bot/v1/cronograma/route";
import * as calibracao from "../../../app/api/bot/v1/calibracao/route";
import * as equipamento from "../../../app/api/bot/v1/equipamentos/[tag]/route";

const TOKEN = "token-ficticio-zzteste-0123456789abcd";
const SETOR = "UTI INFANTIL - 8";
const TEL_SETOR = "+55 11 90000-0381";
const TEL_DIR = "+55 11 90000-0385";
const TEL_GESTAO = "+55 11 90000-0386";
const TEL_MANUT = "+55 11 90000-0387";
const EM_DIA = "HSJ-01386";
const VENCIDO = "HSJ-01491";
const FORA = "HSJ-00175";

let dir = "";
const envAntes = { ...process.env };

before(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "bot-r1-"));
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
  process.env[PAPEIS_BOT_ENV] = "Diretoria,Gestão,Manutenção,Chefia de Enfermagem,Diretoria/Gestão,Compras,Solicitante assistencial";
  resetLimiteApi();
  resetRecusaAuth();
  getDb().exec("DELETE FROM bot_api_auditoria; DELETE FROM bot_usuario_setor; DELETE FROM bot_usuario; DELETE FROM pbi_cache;");
});

function pedido(rota: string, telefone: string) {
  const headers = new Headers();
  headers.set("authorization", `Bearer ${TOKEN}`);
  headers.set("x-bot-telefone", telefone);
  return new Request(`http://local${rota}`, { headers });
}

function pessoa(telefone: string, papel: string) {
  const criado = criarUsuario({ nome: "Pessoa ZZTESTE", papel, telefone, setor: "ZZ" });
  assert.equal(criado.ok, true);
  if (!criado.ok) return "";
  assert.equal(aplicarAcao(criado.data.id, { acao: "aprovar", papel }).ok, true);
  return criado.data.id;
}

function gravar(resource: string, data: unknown) {
  const agora = Date.now() - 30_000;
  getDb()
    .prepare(
      `INSERT INTO pbi_cache (
         cache_key, resource, query, payload, fetched_at, last_attempt_at, last_error_at, last_access_at
       ) VALUES (?, ?, 'zz=1', ?, ?, ?, NULL, ?)`,
    )
    .run(`${resource}:r1`, resource, JSON.stringify({ data }), agora, agora, agora);
}

function plano(tag: string, proxima: string) {
  return {
    Setor: SETOR,
    Equipamento: `Equipamento ${tag}`,
    Modelo: "",
    Fabricante: "",
    Tag: tag,
    PlanoDeManutencao: "CALIBRAÇÃO ZZ",
    TipoDeManutencao: "Calibração",
    DataDaUltima: "",
    ProximaRealizacao: proxima,
    Perioridicade: "",
    Observacao: "",
  };
}

function vincular(usuarioId: string) {
  getDb()
    .prepare(
      `INSERT INTO bot_setor (codigo, nome, unidade, ativo, exportado_em)
       VALUES ('8', 'UTI INFANTIL', '', 1, '2026-01-01T00:00:00.000Z')
       ON CONFLICT(codigo) DO UPDATE SET nome = excluded.nome`,
    )
    .run();
  getDb().prepare("INSERT INTO bot_usuario_setor (usuario_id, setor_codigo) VALUES (?, '8')").run(usuarioId);
}

test("R1 Diretoria não vê vencido nem fora do cronograma; Gestão e Manutenção veem os três", async () => {
  vincular(pessoa(TEL_SETOR, "Chefia de Enfermagem"));
  vincular(pessoa(TEL_DIR, "Diretoria"));
  vincular(pessoa(TEL_GESTAO, "Gestão"));
  pessoa(TEL_MANUT, "Manutenção");
  gravar("equipamentos", [
    { Tag: EM_DIA, Equipamento: "Monitor ZZ em dia", Setor: SETOR, Modelo: "", Fabricante: "", Patrimonio: EM_DIA },
    { Tag: VENCIDO, Equipamento: "Bomba ZZ vencida", Setor: SETOR, Modelo: "", Fabricante: "", Patrimonio: VENCIDO },
    { Tag: FORA, Equipamento: "Berço ZZ sem plano", Setor: SETOR, Modelo: "", Fabricante: "", Patrimonio: FORA },
  ]);
  gravar("cronograma", [plano(EM_DIA, "15/06/2027"), plano(VENCIDO, "01/02/2026")]);
  gravar("os-analitico", []);

  async function cronogramaDe(telefone: string, comSetor: boolean) {
    const rota = comSetor ? `/api/bot/v1/cronograma?setor=${encodeURIComponent(SETOR)}` : "/api/bot/v1/cronograma";
    return (await (await cronograma.GET(pedido(rota, telefone))).json()) as {
      total: number;
      equipamentos: Array<{ tag: string; calibracao: { vencida: boolean; proxima: string | null } }>;
    };
  }

  for (const telefone of [TEL_SETOR, TEL_DIR]) {
    const corpo = await cronogramaDe(telefone, false);
    assert.deepEqual(corpo.equipamentos.map((item) => item.tag), [EM_DIA], telefone);
    assert.equal(corpo.total, 1, telefone);
    assert.equal(corpo.equipamentos[0]?.calibracao.vencida, false);
    assert.equal(JSON.stringify(corpo).includes(VENCIDO), false, telefone);
    assert.equal(JSON.stringify(corpo).includes(FORA), false, telefone);
    assert.equal(JSON.stringify(corpo).includes('"vencida":true'), false, telefone);
  }

  for (const [telefone, comSetor] of [
    [TEL_GESTAO, false],
    [TEL_MANUT, true],
  ] as const) {
    const corpo = await cronogramaDe(telefone, comSetor);
    assert.equal(corpo.total, 3, telefone);
    assert.deepEqual(corpo.equipamentos.map((item) => item.tag).sort(), [EM_DIA, FORA, VENCIDO].sort(), telefone);
    assert.equal(corpo.equipamentos.find((item) => item.tag === VENCIDO)?.calibracao.vencida, true, telefone);
  }

  async function mesesDe(telefone: string, comSetor: boolean) {
    const rota = comSetor
      ? `/api/bot/v1/calibracao?setor=${encodeURIComponent(SETOR)}&ano=2026`
      : "/api/bot/v1/calibracao?ano=2026";
    return (await (await calibracao.GET(pedido(rota, telefone))).json()) as {
      equipamentos: Array<{ tag: string }>;
      meses: Array<{ mes: string; equipamentos: number }>;
    };
  }

  for (const telefone of [TEL_SETOR, TEL_DIR]) {
    const meses = await mesesDe(telefone, false);
    assert.deepEqual(meses.equipamentos.map((item) => item.tag), [EM_DIA], telefone);
    assert.equal(meses.meses.reduce((soma, item) => soma + item.equipamentos, 0), 0, telefone);
    assert.equal(JSON.stringify(meses).includes(VENCIDO), false, telefone);
  }

  for (const [telefone, comSetor] of [
    [TEL_GESTAO, false],
    [TEL_MANUT, true],
  ] as const) {
    const meses = await mesesDe(telefone, comSetor);
    assert.equal(meses.equipamentos.some((item) => item.tag === VENCIDO), true, telefone);
    assert.equal(meses.meses.some((item) => item.mes === "2026-02" && item.equipamentos >= 1), true, telefone);
  }

  async function ficha(telefone: string, tag: string) {
    return equipamento.GET(pedido(`/api/bot/v1/equipamentos/${tag}`, telefone), {
      params: Promise.resolve({ tag }),
    });
  }

  for (const telefone of [TEL_SETOR, TEL_DIR]) {
    assert.equal((await ficha(telefone, EM_DIA)).status, 200, telefone);
    assert.equal((await ficha(telefone, VENCIDO)).status, 404, telefone);
    assert.equal((await ficha(telefone, FORA)).status, 404, telefone);
  }
  for (const telefone of [TEL_GESTAO, TEL_MANUT]) {
    assert.equal((await ficha(telefone, FORA)).status, 200, telefone);
    assert.equal((await ficha(telefone, VENCIDO)).status, 200, telefone);
  }
});
