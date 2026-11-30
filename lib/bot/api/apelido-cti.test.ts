/**
 * R2: CTI e CTI infantil resolvem o setor exato UTI INFANTIL - 8.
 * A fixture também tem UTI ADULTO, e a tabela aponta CTI para ele.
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
import { definirAgoraDaApi } from "@/lib/bot/api/relogio";
import * as cronograma from "../../../app/api/bot/v1/cronograma/route";

const TOKEN = "token-ficticio-zzteste-0123456789abcd";
const INFANTIL = "UTI INFANTIL - 8";
const ADULTO = "UTI ADULTO";
const TEL = "+55 11 90000-0383";

let dir = "";
const envAntes = { ...process.env };

before(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "bot-r2-"));
  process.env.DATABASE_PATH = path.join(dir, "teste.sqlite");
  closeDbForTests();
});

after(() => {
  definirAgoraDaApi(null);
  closeDbForTests();
  process.env = envAntes;
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  definirAgoraDaApi(new Date("2026-11-15T15:00:00.000Z"));
  process.env[BOT_TOKEN_ENV] = TOKEN;
  resetLimiteApi();
  resetRecusaAuth();
  getDb().exec("DELETE FROM bot_api_auditoria; DELETE FROM bot_setor_apelido; DELETE FROM bot_usuario; DELETE FROM pbi_cache;");
});

function pedido(rota: string) {
  const headers = new Headers();
  headers.set("authorization", `Bearer ${TOKEN}`);
  headers.set("x-bot-telefone", TEL);
  return new Request(`http://local${rota}`, { headers });
}

function plano(setor: string, tag: string) {
  return {
    Setor: setor,
    Equipamento: `Equipamento ${tag}`,
    Modelo: "",
    Fabricante: "",
    Tag: tag,
    PlanoDeManutencao: "CALIBRAÇÃO ZZ",
    TipoDeManutencao: "Calibração",
    DataDaUltima: "",
    ProximaRealizacao: "15/06/2027",
    Perioridicade: "",
    Observacao: "",
  };
}

test("CTI e CTI infantil devolvem UTI INFANTIL - 8 mesmo com UTI ADULTO", async () => {
  const criado = criarUsuario({ nome: "Pessoa ZZTESTE", papel: "Diretoria/Gestão", telefone: TEL, setor: "ZZ" });
  assert.equal(criado.ok, true);
  if (!criado.ok) return;
  assert.equal(aplicarAcao(criado.data.id, { acao: "aprovar", papel: "Diretoria/Gestão" }).ok, true);
  getDb().prepare("INSERT INTO bot_setor_apelido (apelido, nome) VALUES ('CTI', 'UTI ADULTO')").run();
  const agora = Date.now() - 30_000;
  getDb()
    .prepare(
      `INSERT INTO pbi_cache (
         cache_key, resource, query, payload, fetched_at, last_attempt_at, last_error_at, last_access_at
       ) VALUES ('cronograma:r2', 'cronograma', 'zz=1', ?, ?, ?, NULL, ?)`,
    )
    .run(JSON.stringify({ data: [plano(INFANTIL, "HSJ-01386"), plano(ADULTO, "HSJ-05000"), plano("UTI ADULTO - 5A", "HSJ-05001")] }), agora, agora, agora);

  for (const consulta of ["CTI", "CTI infantil"]) {
    const json = (await (
      await cronograma.GET(pedido(`/api/bot/v1/cronograma?setor=${encodeURIComponent(consulta)}`))
    ).json()) as { status: string; setor: string; equipamentos: Array<{ tag: string }> };
    assert.equal(json.status, "ok", consulta);
    assert.equal(json.setor, INFANTIL, consulta);
    assert.deepEqual(json.equipamentos.map((item) => item.tag), ["HSJ-01386"], consulta);
  }
});
