/**
 * R1: vencido e fora do cronograma só para Diretoria/Gestão e Manutenção.
 * Fixture sintética da UTI INFANTIL - 8.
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
import * as cronograma from "../../../app/api/bot/v1/cronograma/route";
import * as calibracao from "../../../app/api/bot/v1/calibracao/route";
import * as equipamento from "../../../app/api/bot/v1/equipamentos/[tag]/route";

const TOKEN = "token-ficticio-zzteste-0123456789abcd";
const SETOR = "UTI INFANTIL - 8";
const TEL_SETOR = "+55 11 90000-0381";
const TEL_GEST = "+55 11 90000-0382";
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

test("R1 setor não vê vencido nem fora do cronograma; gestão vê os três", async () => {
  const setor = pessoa(TEL_SETOR, "Chefia de Enfermagem");
  getDb()
    .prepare(
      `INSERT INTO bot_setor (codigo, nome, unidade, ativo, exportado_em)
       VALUES ('8', 'UTI INFANTIL', '', 1, '2026-01-01T00:00:00.000Z')
       ON CONFLICT(codigo) DO UPDATE SET nome = excluded.nome`,
    )
    .run();
  getDb().prepare("INSERT INTO bot_usuario_setor (usuario_id, setor_codigo) VALUES (?, '8')").run(setor);
  pessoa(TEL_GEST, "Diretoria/Gestão");
  gravar("equipamentos", [
    { Tag: EM_DIA, Equipamento: "Monitor ZZ em dia", Setor: SETOR, Modelo: "", Fabricante: "", Patrimonio: EM_DIA },
    { Tag: VENCIDO, Equipamento: "Bomba ZZ vencida", Setor: SETOR, Modelo: "", Fabricante: "", Patrimonio: VENCIDO },
    { Tag: FORA, Equipamento: "Berço ZZ sem plano", Setor: SETOR, Modelo: "", Fabricante: "", Patrimonio: FORA },
  ]);
  gravar("cronograma", [plano(EM_DIA, "15/06/2027"), plano(VENCIDO, "01/02/2026")]);
  gravar("os-analitico", []);

  const doSetor = (await (await cronograma.GET(pedido("/api/bot/v1/cronograma", TEL_SETOR))).json()) as {
    total: number;
    equipamentos: Array<{ tag: string; calibracao: { vencida: boolean; proxima: string | null } }>;
  };
  assert.deepEqual(doSetor.equipamentos.map((item) => item.tag), [EM_DIA]);
  assert.equal(doSetor.total, 1);
  assert.equal(doSetor.equipamentos[0]?.calibracao.vencida, false);
  assert.equal(JSON.stringify(doSetor).includes(VENCIDO), false);
  assert.equal(JSON.stringify(doSetor).includes(FORA), false);

  const daGestao = (await (
    await cronograma.GET(pedido(`/api/bot/v1/cronograma?setor=${encodeURIComponent(SETOR)}`, TEL_GEST))
  ).json()) as { total: number; equipamentos: Array<{ tag: string; calibracao: { vencida: boolean } }> };
  assert.equal(daGestao.total, 3);
  assert.deepEqual(daGestao.equipamentos.map((item) => item.tag).sort(), [EM_DIA, FORA, VENCIDO].sort());
  assert.equal(daGestao.equipamentos.find((item) => item.tag === VENCIDO)?.calibracao.vencida, true);

  const mesesSetor = (await (
    await calibracao.GET(pedido("/api/bot/v1/calibracao?ano=2026", TEL_SETOR))
  ).json()) as { equipamentos: Array<{ tag: string }>; meses: Array<{ mes: string; equipamentos: number }> };
  assert.deepEqual(mesesSetor.equipamentos.map((item) => item.tag), [EM_DIA]);
  assert.equal(mesesSetor.meses.reduce((soma, item) => soma + item.equipamentos, 0), 0);
  assert.equal(JSON.stringify(mesesSetor).includes(VENCIDO), false);

  const mesesGestao = (await (
    await calibracao.GET(pedido(`/api/bot/v1/calibracao?setor=${encodeURIComponent(SETOR)}&ano=2026`, TEL_GEST))
  ).json()) as { equipamentos: Array<{ tag: string }>; meses: Array<{ mes: string; equipamentos: number }> };
  assert.equal(mesesGestao.equipamentos.some((item) => item.tag === VENCIDO), true);
  assert.equal(mesesGestao.meses.some((item) => item.mes === "2026-02" && item.equipamentos >= 1), true);

  const emDia = await equipamento.GET(pedido(`/api/bot/v1/equipamentos/${EM_DIA}`, TEL_SETOR), {
    params: Promise.resolve({ tag: EM_DIA }),
  });
  assert.equal(emDia.status, 200);
  const vencida = await equipamento.GET(pedido(`/api/bot/v1/equipamentos/${VENCIDO}`, TEL_SETOR), {
    params: Promise.resolve({ tag: VENCIDO }),
  });
  assert.equal(vencida.status, 404);
  const fora = await equipamento.GET(pedido(`/api/bot/v1/equipamentos/${FORA}`, TEL_SETOR), {
    params: Promise.resolve({ tag: FORA }),
  });
  assert.equal(fora.status, 404);
  const gestaoFora = await equipamento.GET(pedido(`/api/bot/v1/equipamentos/${FORA}`, TEL_GEST), {
    params: Promise.resolve({ tag: FORA }),
  });
  assert.equal(gestaoFora.status, 200);
});
