import assert from "node:assert/strict";
import { test } from "node:test";
import { ehFeriadoAutomatico, feriadosAutomaticos, pascoa } from "@/lib/ec/feriados";
import { diffHorasUteis, horarioUtilConfig, isDiaUtil, parseHora } from "@/lib/ec/horario-util";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

test("Páscoa conhecida de 2024 a 2028", () => {
  assert.equal(iso(pascoa(2024)), "2024-03-31");
  assert.equal(iso(pascoa(2025)), "2025-04-20");
  assert.equal(iso(pascoa(2026)), "2026-04-05");
  assert.equal(iso(pascoa(2027)), "2027-03-28");
  assert.equal(iso(pascoa(2028)), "2028-04-16");
});

test("móveis de 2026: Carnaval, Sexta-feira Santa e Corpus Christi", () => {
  const f = feriadosAutomaticos(2026);
  for (const d of ["2026-02-16", "2026-02-17", "2026-04-03", "2026-06-04"]) assert.ok(f.has(d), d);
  assert.ok(!f.has("2026-02-18")); // quarta de cinzas não é feriado
});

test("móveis de 2027", () => {
  const f = feriadosAutomaticos(2027);
  for (const d of ["2027-02-08", "2027-02-09", "2027-03-26", "2027-05-27"]) assert.ok(f.has(d), d);
});

test("fixos nacionais, SP e Franca", () => {
  const f = feriadosAutomaticos(2026);
  for (const d of [
    "2026-01-01", "2026-04-21", "2026-05-01", "2026-09-07", "2026-10-12", "2026-11-02", "2026-11-15", "2026-11-20", "2026-12-25",
    "2026-07-09", // SP
    "2026-11-28", "2026-12-08", // Franca
  ]) assert.ok(f.has(d), d);
  assert.ok(!f.has("2026-07-10"));
});

test("horário útil: dia de feriado automático não conta, com env padrão", () => {
  const config = horarioUtilConfig({});
  assert.equal(config.automaticos, true);
  assert.equal(isDiaUtil(new Date(2026, 6, 9), config), false); // 9/7, quinta
  assert.equal(isDiaUtil(new Date(2026, 6, 10), config), true);
  assert.equal(diffHorasUteis(new Date(2026, 1, 16, 7, 0), new Date(2026, 1, 17, 17, 0), config), 0); // Carnaval
  assert.equal(diffHorasUteis(new Date(2026, 3, 2, 16, 0), new Date(2026, 3, 6, 8, 0), config), 2); // qui 16h -> seg 8h, Sexta Santa fora
});

test("EC_FERIADOS manual soma aos automáticos", () => {
  const config = horarioUtilConfig({ EC_FERIADOS: "2026-10-01, lixo ,2026-10-02" });
  assert.equal(isDiaUtil(new Date(2026, 9, 1), config), false);
  assert.equal(isDiaUtil(new Date(2026, 6, 9), config), false);
});

test("EC_FERIADOS_AUTOMATICOS=0 desliga só os automáticos", () => {
  const config = horarioUtilConfig({ EC_FERIADOS_AUTOMATICOS: "0", EC_FERIADOS: "2026-10-01" });
  assert.equal(isDiaUtil(new Date(2026, 6, 9), config), true);
  assert.equal(isDiaUtil(new Date(2026, 9, 1), config), false);
});

test("config sem 'automaticos' (literal antigo) não usa feriado calculado", () => {
  assert.equal(isDiaUtil(new Date(2026, 6, 9), { inicio: 7, fim: 17, feriados: new Set() }), true);
  assert.equal(ehFeriadoAutomatico(2026, "2026-07-09"), true);
});

test("EC_HORA_INICIO/FIM vazio, inválido ou invertido cai no padrão 7–17h", () => {
  const padrao = { inicio: 7, fim: 17 };
  const casos = [
    {},
    { EC_HORA_INICIO: "", EC_HORA_FIM: "" },
    { EC_HORA_INICIO: "   ", EC_HORA_FIM: "abc" },
    { EC_HORA_INICIO: "-1", EC_HORA_FIM: "30" },
    { EC_HORA_INICIO: "17", EC_HORA_FIM: "7" },
    { EC_HORA_INICIO: "9", EC_HORA_FIM: "9" },
  ];
  for (const env of casos) {
    const c = horarioUtilConfig(env);
    assert.deepEqual({ inicio: c.inicio, fim: c.fim }, padrao, JSON.stringify(env));
  }
});

test("EC_HORA_* válidos valem; só um vazio usa o padrão dele", () => {
  assert.deepEqual(
    (({ inicio, fim }) => ({ inicio, fim }))(horarioUtilConfig({ EC_HORA_INICIO: "8", EC_HORA_FIM: "18" })),
    { inicio: 8, fim: 18 },
  );
  const c = horarioUtilConfig({ EC_HORA_INICIO: "8", EC_HORA_FIM: "" });
  assert.deepEqual({ inicio: c.inicio, fim: c.fim }, { inicio: 8, fim: 17 });
  assert.equal(parseHora("07:30"), 7.5);
  assert.equal(parseHora("7,5"), 7.5);
  assert.equal(parseHora(""), null);
});
