import assert from "node:assert/strict";
import { test } from "node:test";
import { cobreJanela, escolherMelhorCopia, janelaDaQuery, type CandidatoCopia } from "./copia";

function cand(parcial: Partial<CandidatoCopia> & { query: string; itens: unknown[] }): CandidatoCopia {
  return { fetchedAt: 1, falhou: false, ...parcial };
}

test("janelaDaQuery lê dataInicio e dataFim e ignora query quebrada", () => {
  assert.deepEqual(
    janelaDaQuery("dataInicio=2026-01-01T00:00:00&dataFim=2027-12-31T23:59:59&listaEmpresaId=2"),
    { inicio: "2026-01-01", fim: "2027-12-31" },
  );
  assert.deepEqual(janelaDaQuery("dataInicio=T00:00:00&dataFim=T23:59:59"), { inicio: null, fim: null });
  assert.equal(cobreJanela("dataInicio=2026-01-01T00:00:00&dataFim=2027-12-31T23:59:59", "2026-01-01", "2027-12-31"), true);
  assert.equal(cobreJanela("dataInicio=2026-11-01T00:00:00&dataFim=2026-11-27T23:59:59", "2026-01-01", "2027-12-31"), false);
});

test("lerLista do cronograma prefere a cópia ano+próximo mesmo com menos itens que a do mês", () => {
  const mes = cand({
    query: "dataInicio=2026-11-01T00:00:00&dataFim=2026-11-27T23:59:59",
    itens: new Array(500).fill({ Tag: "X" }),
    fetchedAt: 9,
  });
  const ano = cand({
    query: "dataInicio=2026-01-01T00:00:00&dataFim=2027-12-31T23:59:59&listaEmpresaId=2",
    itens: new Array(10).fill({ Tag: "HSJ-02932" }),
    fetchedAt: 1,
  });
  const rolante = cand({
    query: "dataInicio=2025-09-27T00:00:00&dataFim=2026-11-27T23:59:59&listaEmpresaId=2",
    itens: new Array(131).fill({ Tag: "HSJ-03154" }),
    fetchedAt: 5,
  });
  const ancora = new Date(2026, 10, 27, 12, 0, 0);
  const melhor = escolherMelhorCopia([mes, ano, rolante], "cronograma", ancora);
  assert.equal(melhor, ano);
  const soOs = escolherMelhorCopia([mes, ano, rolante], "os-analitico", ancora);
  assert.equal(soOs, mes);
});

test("quando nenhuma cópia cobre o ano+próximo, o cronograma prefere a de dataFim mais tarde", () => {
  const rolante = cand({
    query: "dataInicio=2025-09-26T00:00:00&dataFim=2026-11-26T23:59:59&listaEmpresaId=2",
    itens: new Array(131).fill({ Tag: "HSJ-03154" }),
    fetchedAt: 9,
  });
  const calendario = cand({
    query: "dataInicio=2026-01-01T00:00:00&dataFim=2026-12-31T23:59:59&listaEmpresaId=2",
    itens: new Array(466).fill({ Tag: "HSJ-02932" }),
    fetchedAt: 1,
  });
  const ancora = new Date(2026, 10, 27, 12, 0, 0);
  const melhor = escolherMelhorCopia([rolante, calendario], "cronograma", ancora);
  assert.equal(melhor, calendario);
});
