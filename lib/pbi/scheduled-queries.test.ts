import assert from "node:assert/strict";
import { test } from "node:test";
import { janelaCronogramaAgendada, startOfMonthISO, todayISO, toApiDateTime } from "./dates";
import { defaultScheduledQueries } from "./scheduled-queries";

test("o agendador do cronograma usa o ano atual e o próximo, não o mês corrente", () => {
  const ancora = new Date(2026, 10, 27, 9, 0, 0);
  assert.deepEqual(janelaCronogramaAgendada(ancora), { from: "2026-01-01", to: "2027-12-31" });

  const janela = janelaCronogramaAgendada();
  const queries = defaultScheduledQueries();
  const cronogramas = queries.filter((item) => item.resource === "cronograma");
  assert.equal(cronogramas.length, 1);
  const params = cronogramas[0]!.params;
  assert.equal(params.get("dataInicio"), toApiDateTime(janela.from));
  assert.equal(params.get("dataFim"), toApiDateTime(janela.to, true));
  assert.notEqual(params.get("dataInicio"), toApiDateTime(startOfMonthISO()));
  assert.notEqual(params.get("dataFim"), toApiDateTime(todayISO(), true));
});
