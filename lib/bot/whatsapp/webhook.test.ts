import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { closeDbForTests, getDb } from "@/lib/db/client";
import { resetLimiteApi } from "@/lib/bot/api/limite";
import { aplicarAcao, criarUsuario } from "@/lib/bot/usuarios";
import { MSG_BOT_DESATIVADO, MSG_BOT_FORA_ESCOPO, MSG_BOT_LIMITE, MSG_BOT_MENU } from "@/lib/bot/mensagens";
import { ENV_CONVERSA_ATIVA, ENV_PERGUNTAS_HORA } from "@/lib/bot/conversa/config";
import { rotaLiberada } from "@/lib/auth/painel-guard";
import { __setFetchWhatsAppParaTestes } from "@/lib/bot/whatsapp/enviar";
import {
  ENV_APP_SECRET,
  ENV_VERIFY_TOKEN,
  ENV_WEBHOOK_ATIVO,
  __setProcessarMensagemParaTestes,
  assinaturaConfere,
  extrairMensagensTexto,
} from "@/lib/bot/whatsapp/webhook";
import * as webhook from "../../../app/api/whatsapp/webhook/route";

const SEGREDO = "segredo-ficticio-zzteste";
const VERIFY = "verify-ficticio-zzteste";
const URL_WEBHOOK = "http://local/api/whatsapp/webhook";
const CADASTRADO = "5511900000110";
const NAO_CADASTRADO = "5511900000199";

const envAntes = { ...process.env };
let dir = "";
type Envio = { to: string; type: string; texto: string };
let envios: Envio[] = [];

before(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "whatsapp-webhook-"));
  process.env.DATABASE_PATH = path.join(dir, "teste.sqlite");
  closeDbForTests();
});

after(() => {
  closeDbForTests();
  __setFetchWhatsAppParaTestes(null);
  __setProcessarMensagemParaTestes(null);
  process.env = envAntes;
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  process.env[ENV_WEBHOOK_ATIVO] = "true";
  process.env[ENV_VERIFY_TOKEN] = VERIFY;
  process.env[ENV_APP_SECRET] = SEGREDO;
  process.env[ENV_CONVERSA_ATIVA] = "true";
  process.env.AIONSCOPE_WHATSAPP_URL = "https://graph.exemplo.test/v21.0/123/messages";
  process.env.AIONSCOPE_WHATSAPP_TOKEN = "token-ficticio-zzteste";
  delete process.env[ENV_PERGUNTAS_HORA];
  resetLimiteApi();
  envios = [];
  __setProcessarMensagemParaTestes(null);
  __setFetchWhatsAppParaTestes(async (_url, init) => {
    const corpo = JSON.parse(String(init?.body)) as { to: string; type: string; text?: { body: string } };
    envios.push({ to: corpo.to, type: corpo.type, texto: corpo.text?.body ?? "" });
    return new Response("{}", { status: 200 });
  });
  getDb().exec(`
    DELETE FROM whatsapp_webhook_mensagem;
    DELETE FROM bot_conversa;
    DELETE FROM bot_conversa_contador;
    DELETE FROM bot_usuario_setor;
    DELETE FROM bot_usuario;
  `);
});

function pessoa(telefone: string) {
  const criado = criarUsuario({ nome: "Pessoa ZZTESTE", papel: "Solicitante assistencial", telefone, setor: "UTI ZZTESTE" });
  assert.equal(criado.ok, true);
  if (!criado.ok) return;
  assert.equal(aplicarAcao(criado.data.id, { acao: "aprovar", papel: "Solicitante assistencial" }).ok, true);
  getDb()
    .prepare(
      `INSERT INTO bot_setor (codigo, nome, unidade, ativo, exportado_em)
       VALUES ('ZZUT', 'UTI ZZTESTE', '', 1, '2026-01-01T00:00:00.000Z')
       ON CONFLICT(codigo) DO UPDATE SET nome = excluded.nome, ativo = 1`,
    )
    .run();
  getDb().prepare("INSERT OR IGNORE INTO bot_usuario_setor (usuario_id, setor_codigo) VALUES (?, 'ZZUT')").run(criado.data.id);
}

function evento(mensagens: unknown[], extra: Record<string, unknown> = {}) {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "0",
        changes: [
          {
            field: "messages",
            value: { messaging_product: "whatsapp", metadata: { phone_number_id: "0" }, messages: mensagens, ...extra },
          },
        ],
      },
    ],
  };
}

function texto(wamid: string, de: string, corpo: string) {
  return { from: de, id: wamid, timestamp: "1796400000", type: "text", text: { body: corpo } };
}

function assinar(corpo: string, segredo = SEGREDO) {
  return `sha256=${createHmac("sha256", segredo).update(corpo, "utf8").digest("hex")}`;
}

function post(payload: unknown, assinatura?: string | null) {
  const corpo = typeof payload === "string" ? payload : JSON.stringify(payload);
  const headers = new Headers({ "content-type": "application/json" });
  if (assinatura !== null) headers.set("x-hub-signature-256", assinatura ?? assinar(corpo));
  return webhook.POST(new Request(URL_WEBHOOK, { method: "POST", headers, body: corpo }));
}

function conversas() {
  return getDb().prepare("SELECT decisao, pergunta FROM bot_conversa ORDER BY criado_em").all() as Array<{
    decisao: string;
    pergunta: string;
  }>;
}

function wamids() {
  return (getDb().prepare("SELECT COUNT(*) n FROM whatsapp_webhook_mensagem").get() as { n: number }).n;
}

test("GET de verificação devolve o challenge só com o verify token certo", async () => {
  const ok = await webhook.GET(new Request(`${URL_WEBHOOK}?hub.mode=subscribe&hub.verify_token=${VERIFY}&hub.challenge=12345`));
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), "12345");
  const ruim = await webhook.GET(new Request(`${URL_WEBHOOK}?hub.mode=subscribe&hub.verify_token=outro&hub.challenge=12345`));
  assert.equal(ruim.status, 403);
  const modo = await webhook.GET(new Request(`${URL_WEBHOOK}?hub.mode=unsubscribe&hub.verify_token=${VERIFY}&hub.challenge=1`));
  assert.equal(modo.status, 403);
  delete process.env[ENV_VERIFY_TOKEN];
  const semEnv = await webhook.GET(new Request(`${URL_WEBHOOK}?hub.mode=subscribe&hub.verify_token=&hub.challenge=1`));
  assert.equal(semEnv.status, 403);
});

test("POST com assinatura válida processa; inválida ou ausente dá 401 e não grava", async () => {
  pessoa("+55 11 90000-0110");
  const payload = evento([texto("wamid.A1", CADASTRADO, "ajuda")]);
  const corpo = JSON.stringify(payload);
  const invalida = await post(corpo, assinar(corpo, "outro-segredo"));
  assert.equal(invalida.status, 401);
  const ausente = await post(corpo, null);
  assert.equal(ausente.status, 401);
  const malformada = await post(corpo, "sha256=xyz");
  assert.equal(malformada.status, 401);
  assert.equal(wamids(), 0);
  assert.equal(conversas().length, 0);
  assert.equal(envios.length, 0);

  const valida = await post(corpo);
  assert.equal(valida.status, 200);
  assert.equal(wamids(), 1);
  assert.equal(conversas()[0]?.decisao, "menu");
  assert.equal(envios.length, 1);
  assert.equal(envios[0]?.texto, MSG_BOT_MENU);
  assert.equal(envios[0]?.to, CADASTRADO);
});

test("assinatura usa o corpo cru: corpo alterado depois de assinar é recusado", () => {
  process.env[ENV_APP_SECRET] = SEGREDO;
  const corpo = JSON.stringify(evento([texto("wamid.B1", CADASTRADO, "ajuda")]));
  const assinatura = assinar(corpo);
  assert.equal(assinaturaConfere(corpo, assinatura), true);
  assert.equal(assinaturaConfere(`${corpo} `, assinatura), false);
  delete process.env[ENV_APP_SECRET];
  assert.equal(assinaturaConfere(corpo, assinatura), false);
});

test("idempotência: a mesma wamid reentregue não tria nem responde de novo", async () => {
  pessoa("+55 11 90000-0110");
  const payload = evento([texto("wamid.C1", CADASTRADO, "status da OS 12345")]);
  assert.equal((await post(payload)).status, 200);
  assert.equal((await post(payload)).status, 200);
  assert.equal((await post(payload)).status, 200);
  assert.equal(wamids(), 1);
  assert.equal(conversas().length, 1);
  assert.equal(conversas()[0]?.decisao, "permitido");
  // permitido não tem resposta pronta: fica registrado para o consumidor responder.
  assert.equal(envios.length, 0);
});

test("status, eco e mensagens que não são texto são ignorados", async () => {
  pessoa("+55 11 90000-0110");
  const status = {
    object: "whatsapp_business_account",
    entry: [{ id: "0", changes: [{ field: "messages", value: { statuses: [{ id: "wamid.S1", status: "delivered" }] } }] }],
  };
  const eco = {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "0",
        changes: [{ field: "smb_message_echoes", value: { message_echoes: [texto("wamid.E1", CADASTRADO, "ajuda")] } }],
      },
    ],
  };
  const imagem = evento([{ from: CADASTRADO, id: "wamid.I1", timestamp: "1", type: "image", image: { id: "x" } }]);
  for (const payload of [status, eco, imagem]) assert.equal((await post(payload)).status, 200);
  assert.equal(extrairMensagensTexto(eco).length, 0);
  assert.equal(wamids(), 0);
  assert.equal(conversas().length, 0);
  assert.equal(envios.length, 0);
  assert.equal((await post("{nao json")).status, 200);
});

test("flag do webhook desligada: GET e POST respondem 404 e nada é gravado", async () => {
  pessoa("+55 11 90000-0110");
  for (const valor of [undefined, "false", "TRUE", "1"]) {
    if (valor === undefined) delete process.env[ENV_WEBHOOK_ATIVO];
    else process.env[ENV_WEBHOOK_ATIVO] = valor;
    const get = await webhook.GET(new Request(`${URL_WEBHOOK}?hub.mode=subscribe&hub.verify_token=${VERIFY}&hub.challenge=1`));
    assert.equal(get.status, 404, String(valor));
    const p = await post(evento([texto(`wamid.F-${valor}`, CADASTRADO, "ajuda")]));
    assert.equal(p.status, 404, String(valor));
  }
  assert.equal(wamids(), 0);
  assert.equal(conversas().length, 0);
});

test("conversa desligada: não grava e responde a mensagem padrão de indisponível", async () => {
  pessoa("+55 11 90000-0110");
  delete process.env[ENV_CONVERSA_ATIVA];
  assert.equal((await post(evento([texto("wamid.D1", CADASTRADO, "ajuda")]))).status, 200);
  assert.equal(conversas().length, 0);
  assert.equal(envios.length, 1);
  assert.equal(envios[0]?.texto, MSG_BOT_DESATIVADO);
});

test("limite por pessoa da fase 2 vale no webhook", async () => {
  pessoa("+55 11 90000-0110");
  process.env[ENV_PERGUNTAS_HORA] = "2";
  for (let i = 0; i < 3; i++) {
    assert.equal((await post(evento([texto(`wamid.L${i}`, CADASTRADO, `status da OS ${100 + i}`)]))).status, 200);
  }
  const decisoes = conversas().map((c) => c.decisao);
  assert.deepEqual(decisoes, ["permitido", "permitido", "limite"]);
  assert.equal(envios.length, 1);
  assert.equal(envios[0]?.texto, MSG_BOT_LIMITE);
});

test("fora de escopo e não cadastrado recebem as mensagens padrão da triagem", async () => {
  pessoa("+55 11 90000-0110");
  await post(evento([texto("wamid.G1", CADASTRADO, "me conta uma piada")]));
  await post(evento([texto("wamid.G2", NAO_CADASTRADO, "status da OS 12345")]));
  assert.equal(envios.length, 2);
  assert.equal(envios[0]?.texto, MSG_BOT_FORA_ESCOPO);
  assert.match(envios[1]?.texto ?? "", /não está cadastrado/);
  assert.equal(conversas().length, 1);
});

test("a rota do webhook é pública no middleware (sem sessão)", () => {
  assert.equal(rotaLiberada("/api/whatsapp/webhook"), true);
});

test("a tabela de idempotência não guarda telefone nem texto", async () => {
  const colunas = getDb().prepare("PRAGMA table_info(whatsapp_webhook_mensagem)").all() as Array<{ name: string }>;
  assert.deepEqual(colunas.map((c) => c.name).sort(), ["recebido_em", "wamid"]);
});

test("B-4: falha no processamento libera o wamid e a reentrega da Meta é tratada", async () => {
  pessoa("+55 11 90000-0110");
  let tentativas = 0;
  __setProcessarMensagemParaTestes(async (msg) => {
    tentativas += 1;
    if (tentativas === 1) throw new Error("falha simulada no processamento");
    return { decisao: "menu", respondeu: true, envioOk: true };
  });
  const payload = evento([texto("wamid.B4", CADASTRADO, "ajuda")]);
  assert.equal((await post(payload)).status, 200);
  assert.equal(wamids(), 0);
  assert.equal(tentativas, 1);

  assert.equal((await post(payload)).status, 200);
  assert.equal(tentativas, 2);
  assert.equal(wamids(), 1);

  assert.equal((await post(payload)).status, 200);
  assert.equal(tentativas, 2);
  assert.equal(wamids(), 1);
});
