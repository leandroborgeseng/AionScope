import assert from "node:assert/strict";
import { test } from "node:test";
import Database from "better-sqlite3";
import { aplicarMigration022OsHistorico } from "@/lib/db/migrations/022_os_historico";
import { contarOsPorTag, inicioJanelaOs, rotuloJanelaOs } from "@/lib/ec/ciclo-os";
import { coberturaOsMeses, lerOsHistorico, mesclarOs, salvarOsHistorico } from "@/lib/ec/os-historico";

function banco() {
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, applied_at TEXT NOT NULL);`);
  aplicarMigration022OsHistorico(db);
  return db;
}

const os = (n: string, tag: string, abertura: string, tipo = "A - Corretiva") => ({ OS: n, Tag: tag, Abertura: abertura, TipoDeManutencao: tipo, Tipo: "" });

test("upsert: gravar duas vezes não duplica e atualiza o tipo", () => {
  const db = banco();
  const agora = new Date(2026, 11, 3, 12, 0, 0);
  assert.equal(salvarOsHistorico(db, [os("1", "ZZ-1", "10/01/2025 08:00:00"), os("2", "ZZ-1", "11/01/2025 08:00:00")], agora), 2);
  salvarOsHistorico(db, [os("1", "ZZ-1", "10/01/2025 08:00:00", "Preventiva")], agora);
  const lidas = lerOsHistorico(db);
  assert.equal(lidas.length, 2);
  assert.equal(lidas.find((l) => l.OS === "1")?.TipoDeManutencao, "Preventiva");
  db.close();
});

test("ignora OS sem tag, sem chave ou sem abertura válida", () => {
  const db = banco();
  const n = salvarOsHistorico(db, [os("1", "", "10/01/2025 08:00:00"), os("", "ZZ", "10/01/2025 08:00:00"), os("3", "ZZ", "lixo")]);
  assert.equal(n, 0);
  assert.equal(lerOsHistorico(db).length, 0);
  db.close();
});

test("não guarda dados pessoais: só colunas de contagem", () => {
  const db = banco();
  const cols = (db.prepare("PRAGMA table_info(os_historico)").all() as Array<{ name: string }>).map((c) => c.name);
  assert.deepEqual(cols.sort(), ["abertura", "abertura_ms", "atualizado_em", "os_key", "primeira_vez_em", "tag", "tipo", "tipo_manutencao"]);
  db.close();
});

test("cobertura: 24 sem histórico, cresce 1 mês por mês desde a primeira carga, teto 36", () => {
  const db = banco();
  const t0 = new Date(2026, 11, 3, 12, 0, 0);
  assert.equal(coberturaOsMeses(db, t0), 24);
  salvarOsHistorico(db, [], t0); // lista vazia não marca cobertura
  assert.equal(coberturaOsMeses(db, t0), 24);
  salvarOsHistorico(db, [os("1", "ZZ-1", "10/01/2025 08:00:00")], t0);
  assert.equal(coberturaOsMeses(db, t0), 24);
  assert.equal(coberturaOsMeses(db, new Date(2027, 0, 2)), 24); // < 1 mês cheio
  assert.equal(coberturaOsMeses(db, new Date(2027, 0, 3, 12)), 25);
  assert.equal(coberturaOsMeses(db, new Date(2027, 5, 3, 12)), 30);
  assert.equal(coberturaOsMeses(db, new Date(2027, 11, 3, 12)), 36);
  assert.equal(coberturaOsMeses(db, new Date(2030, 0, 1)), 36);
  db.close();
});

test("a primeira carga não é regravada (upsert preserva a data de cobertura)", () => {
  const db = banco();
  salvarOsHistorico(db, [os("1", "ZZ-1", "10/01/2025 08:00:00")], new Date(2026, 11, 3, 12));
  salvarOsHistorico(db, [os("1", "ZZ-1", "10/01/2025 08:00:00")], new Date(2027, 5, 3, 12));
  assert.equal(coberturaOsMeses(db, new Date(2027, 5, 3, 12)), 30);
  db.close();
});

test("mesclar: API manda; histórico só acrescenta OS que a API não trouxe", () => {
  const api = [os("1", "ZZ-1", "10/01/2026 08:00:00", "Preventiva")];
  const hist = [os("1", "ZZ-1", "10/01/2026 08:00:00", "A - Corretiva"), os("9", "ZZ-1", "10/01/2024 08:00:00")];
  const m = mesclarOs(api, hist);
  assert.equal(m.length, 2);
  assert.equal(m.find((x) => x.OS === "1")?.TipoDeManutencao, "Preventiva");
});

test("fim a fim: OS com 30 meses só conta quando a janela é de 30 meses", () => {
  const db = banco();
  const primeira = new Date(2026, 5, 3, 12); // carga em jun/2026 viu OS de jun/2024 em diante
  salvarOsHistorico(db, [os("1", "ZZ-1", "10/07/2024 08:00:00"), os("2", "ZZ-1", "10/01/2026 08:00:00")], primeira);
  const agora = new Date(2026, 11, 3, 12); // 6 meses depois: janela 30 meses
  const meses = coberturaOsMeses(db, agora);
  assert.equal(meses, 30);
  const api = [os("2", "ZZ-1", "10/01/2026 08:00:00")]; // a API (24m) já não traz a OS de jul/2024
  const juntas = mesclarOs(api, lerOsHistorico(db, inicioJanelaOs(agora, meses).getTime()));
  assert.equal(contarOsPorTag(juntas, agora, meses).get("ZZ-1")?.total, 2);
  assert.equal(contarOsPorTag(api, agora, 24).get("ZZ-1")?.total, 1);
  assert.equal(rotuloJanelaOs(meses), "30 meses");
  db.close();
});
