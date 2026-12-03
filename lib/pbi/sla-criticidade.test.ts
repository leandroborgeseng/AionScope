import assert from "node:assert/strict";
import { test } from "node:test";
import { diffBusinessHours } from "./business-hours";
import {
  buildSlaCriticidade,
  notaSlaCriticidade,
  recorteSlaCriticidade,
  type SlaCriticidadeRow,
} from "./sla-criticidade";
import type { EquipamentoItem, OsAnaliticoItem } from "./types";
import { rollingYearRange } from "./volume-ec";

const TAG = "TAG-SLA";
const medicalTags = new Set([TAG]);
const medicalIds = new Set<number>();

function os(
  partial: Partial<OsAnaliticoItem> & Pick<OsAnaliticoItem, "OS" | "Abertura">,
): OsAnaliticoItem {
  return {
    CodigoSerialOS: Number(String(partial.OS).replace(/\D/g, "") || 1),
    Empresa: "Hospital",
    Oficina: "EC",
    Responsavel: "",
    Tipo: "",
    Prioridade: "ALTA",
    TipoDeManutencao: "A - CORRETIVA",
    SituacaoDaOS: "Fechada",
    ComplexidadeDaOS: "",
    PlanoDeManutencao: "",
    Tag: TAG,
    Equipamento: "Ventilador",
    Modelo: "",
    Fabricante: "",
    Setor: "UTI",
    CentroDeCusto: "",
    Parada: "",
    Funcionamento: "",
    Fechamento: "",
    Ocorrencia: "",
    Causa: "",
    Pendencia: "",
    PendenciaAberta: "",
    PrazoDeEncerramentoOs: "",
    Servico: "",
    HorasTrabalhadas: "",
    TecnicoResolvedor: "",
    Custo: "",
    Status: "",
    DataDoAtendimento: "",
    ...partial,
  } as OsAnaliticoItem;
}

function eq(criticidade: string): EquipamentoItem {
  return { Id: 1, Tag: TAG, Equipamento: "Ventilador", Setor: "UTI", Criticidade: criticidade } as EquipamentoItem;
}

/** 2/12/2026: intervalo rolante inclui jul/2026 e ago/2026. */
const range = rollingYearRange(new Date(2026, 11, 2, 12, 0, 0));

function build(items: OsAnaliticoItem[], criticidade = "CRÍTICO") {
  return buildSlaCriticidade(items, range, medicalTags, medicalIds, [eq(criticidade)]);
}

function row(items: OsAnaliticoItem[], osId: string): SlaCriticidadeRow {
  const found = build(items).noIntervalo.find((r) => r.OS === osId);
  assert.ok(found, `OS ${osId} deveria entrar no recorte`);
  return found;
}

test("nota da tela usa o expediente da EC (padrão 7h–17h)", () => {
  assert.equal(notaSlaCriticidade({ inicio: 7, fim: 17, feriados: new Set() }), "Desde ago/2026 · horas úteis (seg–sex 7h–17h)");
  assert.equal(notaSlaCriticidade({ inicio: 8, fim: 18, feriados: new Set() }), "Desde ago/2026 · horas úteis (seg–sex 8h–18h)");
});

test("sexta 17h atendido segunda 9h = 2h úteis", () => {
  // 7/8/2026 é sexta; 10/8/2026 é segunda. Expediente 7h–17h: sexta já fechou às 17h; segunda 7h–9h = 2h.
  const from = new Date(2026, 7, 7, 17, 0, 0);
  const to = new Date(2026, 7, 10, 9, 0, 0);
  assert.equal(diffBusinessHours(from, to), 2);

  const r = row(
    [os({ OS: "100", Abertura: "07/08/2026 17:00", DataDoAtendimento: "10/08/2026 09:00" })],
    "100",
  );
  assert.equal(r.horasUteisAteAtendimento, 2);
  assert.equal(r.noPrazo, true);
  assert.equal(r.status, "Dentro do prazo");
});

test("aberto sábado: só conta o expediente da segunda", () => {
  // 8/8/2026 sábado 10h → 10/8/2026 segunda 9h = 2h (segunda 7h–9h).
  const r = row(
    [os({ OS: "101", Abertura: "08/08/2026 10:00", DataDoAtendimento: "10/08/2026 09:00" })],
    "101",
  );
  assert.equal(r.horasUteisAteAtendimento, 2);
  assert.equal(r.aberturaDate.getDay(), 6);
});

test("aberto fora do horário comercial espera o próximo expediente", () => {
  // Sexta 19h (depois das 17h) → segunda 9h = 2h úteis.
  const r = row(
    [os({ OS: "102", Abertura: "07/08/2026 19:00", DataDoAtendimento: "10/08/2026 09:00" })],
    "102",
  );
  assert.equal(r.horasUteisAteAtendimento, 2);
});

test("corte de agosto: OS de julho saem do total e da série mensal", () => {
  const items = [
    os({ OS: "JUL", Abertura: "31/07/2026 10:00", DataDoAtendimento: "31/07/2026 11:00" }),
    os({ OS: "AGO", Abertura: "03/08/2026 10:00", DataDoAtendimento: "03/08/2026 11:00" }),
  ];
  const recorte = recorteSlaCriticidade(range);
  assert.equal(recorte.fromISO, "2026-08-01");
  assert.ok(recorte.months.every((m) => m.year > 2026 || (m.year === 2026 && m.month >= 7)));
  assert.equal(recorte.months[0].key, "2026-08");

  const dados = build(items);
  assert.deepEqual(dados.noIntervalo.map((r) => r.OS), ["AGO"]);
  assert.equal(dados.noPrazo, 1);
  assert.equal(dados.comPrazo, 1);
  assert.ok(!dados.months.some((m) => m.key === "2026-07"));
  const ago = dados.months.find((m) => m.key === "2026-08");
  assert.ok(ago);
  assert.equal(ago.comPrazo, 1);
  assert.equal(ago.noPrazo, 1);
});
