import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = mkdtempSync(path.join(os.tmpdir(), "aion-evo-"));
process.env.DATABASE_PATH = path.join(dir, "t.sqlite");
process.env.PBI_BASE_URL = "http://gt.invalid";
process.env.PBI_TOKEN_OS_ANALITICO = "tok-test";
process.env.PBI_TOKEN_OS_ANALITICO_RESUMIDO = "tok-test";
process.env.PBI_TOKEN_EQUIPAMENTOS = "tok-test";

import assert from "node:assert/strict";
import { after, test } from "node:test";
import { closeDbForTests } from "@/lib/db/client";
import { __setClockForTests, __setFetchForTests, invalidarCachePbi } from "@/lib/pbi/client";
import { carregarEvolucaoHistorica, invalidarCacheEvolucao } from "./carregar-evolucao";

let agora = Date.parse("2026-06-15T15:00:00Z");
let modo: "falha" | "ok" = "falha";
let chamadas = 0;

const OS = {
  OS: "100",
  Oficina: "ENGENHARIA CLÍNICA",
  TipoDeManutencao: "A - CORRETIVA ENGENHARIA CLÍNICA",
  SituacaoDaOS: "Fechada",
  Abertura: "15/03/2024 10:00:00",
};

__setClockForTests(() => agora);
__setFetchForTests(async (url) => {
  chamadas += 1;
  const alvo = String(url);
  if (modo === "falha") return new Response("indisponivel", { status: 503 });
  if (alvo.includes("equipamentos")) return Response.json([]);
  if (alvo.includes("resumida")) return Response.json({ Itens: [OS], TotalItens: 1 });
  return Response.json([OS]);
});

after(() => {
  __setFetchForTests(null);
  __setClockForTests(null);
  closeDbForTests();
  rmSync(dir, { recursive: true, force: true });
});

test("falha das fontes de OS não gruda API indisponivel; a abertura seguinte busca de novo", async () => {
  invalidarCacheEvolucao();
  invalidarCachePbi();
  modo = "falha";
  chamadas = 0;

  const ruim = await carregarEvolucaoHistorica();
  assert.equal(ruim.chamadosPeriodoApi, "indisponivel");
  assert.equal(ruim.chamadosTotal, 0);
  assert.match(ruim.avisos.join(" "), /Falha os-resumida/);
  const depoisDaFalha = chamadas;
  assert.ok(depoisDaFalha >= 3);

  agora += 120_000;
  modo = "ok";
  const bom = await carregarEvolucaoHistorica();
  assert.ok(chamadas > depoisDaFalha, "a falha não ficou em cache por 30 min");
  assert.equal(bom.chamadosPeriodoApi, "Todos");
  assert.equal(bom.chamadosTotal, 1);

  const noCache = chamadas;
  const deNovo = await carregarEvolucaoHistorica();
  assert.equal(chamadas, noCache);
  assert.equal(deNovo.chamadosTotal, 1);
  assert.equal(deNovo.chamadosPeriodoApi, "Todos");
});
