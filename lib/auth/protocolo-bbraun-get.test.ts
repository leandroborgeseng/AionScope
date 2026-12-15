import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { COOKIE_SESSAO_CONTRATOS, criarTokenSessao } from "./contratos-sessao";
import { NOME_PDF_PROTOCOLO_BBRAUN_INFUSOMAT } from "../treinamentos/protocolo-bbraun";
import * as pdf from "../../app/api/treinamentos/protocolos/bbraun-infusomat-compactplus/route";

let dir = "";
const envAntes = { ...process.env };
const PDF_FICTICIO = Buffer.concat([Buffer.from("%PDF-1.4\n% protocolo fictício\n"), Buffer.alloc(200, 0x20)]);

before(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "aion-prot-bbraun-"));
  writeFileSync(path.join(dir, "mini.pdf"), PDF_FICTICIO);
});
after(() => {
  process.env = envAntes;
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  process.env.CONTRATOS_ADMIN_PASSWORD = "senha-ficticia-de-teste";
  process.env.SESSION_SECRET = "s".repeat(40);
  process.env.TREINAMENTOS_PROTOCOLO_BBRAUN_PATH = path.join(dir, "mini.pdf");
  delete process.env.TREINAMENTOS_EVIDENCIAS_TOKEN;
});

const SESSAO = () => `${COOKIE_SESSAO_CONTRATOS}=${criarTokenSessao()}`;
const get = (headers: Record<string, string> = {}) =>
  pdf.GET(new Request("http://local/api/treinamentos/protocolos/bbraun-infusomat-compactplus", { headers }));

test("GET protocolo TSC B. Braun sem sessão → 401 e não devolve PDF", async () => {
  const r = await get();
  assert.equal(r.status, 401);
  assert.notEqual(r.headers.get("content-type"), "application/pdf");
  const j = (await r.json()) as Record<string, unknown>;
  assert.equal(j.ok, false);
  assert.equal(typeof j.message, "string");

  process.env.TREINAMENTOS_EVIDENCIAS_TOKEN = "token-ficticio-de-teste";
  const comToken = await get({ authorization: "Bearer token-ficticio-de-teste" });
  assert.equal(comToken.status, 401);
  assert.notEqual(comToken.headers.get("content-type"), "application/pdf");
});

test("GET protocolo TSC B. Braun com sessão → 200 PDF inline em stream", async () => {
  const r = await get({ cookie: SESSAO() });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "application/pdf");
  assert.match(r.headers.get("content-disposition") ?? "", /inline/);
  assert.match(r.headers.get("content-disposition") ?? "", new RegExp(NOME_PDF_PROTOCOLO_BBRAUN_INFUSOMAT));
  assert.equal(r.headers.get("content-length"), String(PDF_FICTICIO.length));
  assert.equal(Buffer.from(await r.arrayBuffer()).subarray(0, 4).toString(), "%PDF");
});

test("GET protocolo: cancelar no meio não gera uncaughtException", async () => {
  const grande = Buffer.alloc(1024 * 1024, 0x25);
  grande.write("%PDF-1.4\n", 0);
  writeFileSync(path.join(dir, "grande.pdf"), grande);
  process.env.TREINAMENTOS_PROTOCOLO_BBRAUN_PATH = path.join(dir, "grande.pdf");

  const erros: string[] = [];
  const onErro = (err: Error) => {
    erros.push(`${(err as NodeJS.ErrnoException).code ?? ""} ${err.message}`);
  };
  process.on("uncaughtException", onErro);
  const ac = new AbortController();
  try {
    const r = await pdf.GET(
      new Request("http://local/api/treinamentos/protocolos/bbraun-infusomat-compactplus", {
        headers: { cookie: SESSAO() },
        signal: ac.signal,
      }),
    );
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("content-length"), String(grande.length));
    const reader = r.body?.getReader();
    assert.ok(reader);
    const primeiro = await reader.read();
    assert.equal(primeiro.done, false);
    assert.ok((primeiro.value?.byteLength ?? 0) > 0);
    assert.ok((primeiro.value?.byteLength ?? 0) < grande.length);
    ac.abort();
    await reader.cancel();
    await new Promise((resolve) => setTimeout(resolve, 40));
    assert.deepEqual(erros, []);
  } finally {
    process.off("uncaughtException", onErro);
  }
});
