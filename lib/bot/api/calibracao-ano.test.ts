/**
 * R3: na virada, a próxima de janeiro do ano seguinte não sai como mês do ano corrente.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { closeDbForTests, getDb } from "@/lib/db/client";
import { consultarCalibracao } from "@/lib/bot/api/calibracao";
import { aplicarAcao, criarUsuario } from "@/lib/bot/usuarios";

const TEL = "+55 11 90000-0384";
const AGORA = new Date("2026-12-01T15:00:00.000Z");

let dir = "";
const envAntes = { ...process.env };

before(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "bot-r3-"));
  process.env.DATABASE_PATH = path.join(dir, "teste.sqlite");
  closeDbForTests();
});

after(() => {
  closeDbForTests();
  process.env = envAntes;
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  getDb().exec("DELETE FROM bot_usuario; DELETE FROM pbi_cache;");
});

function plano(tag: string, proxima: string, periodicidade: string) {
  return {
    Setor: "Setor Virada ZZ",
    Equipamento: `Equipamento ${tag}`,
    Modelo: "",
    Fabricante: "",
    Tag: tag,
    PlanoDeManutencao: "CALIBRAÇÃO ZZ",
    TipoDeManutencao: "Calibração",
    DataDaUltima: "",
    ProximaRealizacao: proxima,
    Perioridicade: periodicidade,
    Observacao: "",
  };
}

test("dezembro fica em 2026 e janeiro seguinte sai como 2027-01", async () => {
  const criado = criarUsuario({ nome: "Pessoa ZZTESTE", papel: "Diretoria/Gestão", telefone: TEL, setor: "ZZ" });
  assert.equal(criado.ok, true);
  if (!criado.ok) return;
  assert.equal(aplicarAcao(criado.data.id, { acao: "aprovar", papel: "Diretoria/Gestão" }).ok, true);
  const agora = Date.now() - 30_000;
  getDb()
    .prepare(
      `INSERT INTO pbi_cache (
         cache_key, resource, query, payload, fetched_at, last_attempt_at, last_error_at, last_access_at
       ) VALUES ('cronograma:r3', 'cronograma', 'zz=1', ?, ?, ?, NULL, ?)`,
    )
    .run(
      JSON.stringify({
        data: [
          plano("ZZ-DEZ", "15/12/2026", ""),
          plano("ZZ-JAN", "15/01/2027", "Anual"),
          plano("ZZ-SOLTO", "10/01/2027", ""),
        ],
      }),
      agora,
      agora,
      agora,
    );

  const resposta = consultarCalibracao(
    new Request("http://local/api/bot/v1/calibracao?setor=setor%20virada%20zz"),
    criado.data.id,
    AGORA,
  );
  assert.equal(resposta.status, 200);
  const json = (await resposta.json()) as { ano: number; meses: Array<{ mes: string; equipamentos: number }> };
  assert.equal(json.ano, 2026);
  assert.deepEqual(json.meses, [
    { mes: "2026-12", equipamentos: 1 },
    { mes: "2027-01", equipamentos: 2 },
  ]);
});
