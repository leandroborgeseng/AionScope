/**
 * Percorre a suíte de frases dos ciclos 1 e 2.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { closeDbForTests, getDb } from "@/lib/db/client";
import { aplicarAcao, criarUsuario } from "@/lib/bot/usuarios";
import { ENV_CONVERSA_ATIVA, ENV_PERGUNTAS_DIA, ENV_PERGUNTAS_HORA } from "@/lib/bot/conversa/config";
import { triar } from "@/lib/bot/conversa/triagem";
import { FRASES_TRIAGEM } from "./frases.fixture";

const TEL = "+55 11 90000-0391";

let dir = "";
const envAntes = { ...process.env };

before(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "bot-frases-"));
  process.env.DATABASE_PATH = path.join(dir, "teste.sqlite");
  process.env[ENV_CONVERSA_ATIVA] = "true";
  process.env[ENV_PERGUNTAS_HORA] = "500";
  process.env[ENV_PERGUNTAS_DIA] = "500";
  closeDbForTests();
  const criado = criarUsuario({ nome: "Pessoa ZZTESTE", papel: "Chefia de Enfermagem", telefone: TEL, setor: "ZZ" });
  assert.equal(criado.ok, true);
  if (!criado.ok) return;
  assert.equal(aplicarAcao(criado.data.id, { acao: "aprovar", papel: "Chefia de Enfermagem" }).ok, true);
  getDb().prepare("INSERT INTO bot_usuario_setor (usuario_id, setor_codigo) VALUES (?, '8')").run(criado.data.id);
});

after(() => {
  closeDbForTests();
  process.env = envAntes;
  rmSync(dir, { recursive: true, force: true });
});

test("suíte de frases dos ciclos 1 e 2", () => {
  assert.equal(FRASES_TRIAGEM.length >= 40, true);
  for (const frase of FRASES_TRIAGEM) {
    const resultado = triar({ telefone: TEL, pergunta: frase.pergunta });
    const corpo = resultado.corpo as { decisao?: string; bloqueio?: string };
    assert.equal(corpo.decisao, frase.decisao, `${frase.id}: ${frase.pergunta}`);
    assert.equal(corpo.bloqueio, frase.bloqueio, `${frase.id}: ${frase.pergunta}`);
  }
});
