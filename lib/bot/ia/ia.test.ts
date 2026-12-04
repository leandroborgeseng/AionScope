import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { closeDbForTests, getDb } from "@/lib/db/client";
import { resetLimiteApi } from "@/lib/bot/api/limite";
import { aplicarAcao, criarUsuario } from "@/lib/bot/usuarios";
import { ENV_CONVERSA_ATIVA } from "@/lib/bot/conversa/config";
import { __setFetchWhatsAppParaTestes } from "@/lib/bot/whatsapp/enviar";
import { ENV_APP_SECRET, ENV_WEBHOOK_ATIVO } from "@/lib/bot/whatsapp/webhook";
import * as webhook from "../../../app/api/whatsapp/webhook/route";
import { validarChamada } from "./ferramentas";
import { MSG_IA_NAO_ENCONTROU, MSG_IA_REGISTRADA, responderComIa } from "./responder";
import { ENV_IA_ATIVA, ENV_IA_MODELO, ENV_XAI_API_KEY, MAX_TOKENS_REDACAO, MODELO_PADRAO, __setFetchIaParaTestes, modeloIa } from "./xai";

const AGORA = new Date();
const CADASTRADO = "5511900000110";
const SEGREDO_META = "segredo-ficticio-zzteste";

const envAntes = { ...process.env };
let dir = "";

type PedidoIa = { url: string; corpo: Record<string, unknown> };
let pedidosIa: PedidoIa[] = [];
let enviosWhats: Array<{ to: string; texto: string }> = [];

before(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "bot-ia-"));
  process.env.DATABASE_PATH = path.join(dir, "teste.sqlite");
  closeDbForTests();
});

after(() => {
  closeDbForTests();
  __setFetchIaParaTestes(null);
  __setFetchWhatsAppParaTestes(null);
  process.env = envAntes;
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  process.env[ENV_IA_ATIVA] = "true";
  process.env[ENV_XAI_API_KEY] = "chave-ficticia-zzteste";
  delete process.env[ENV_IA_MODELO];
  process.env[ENV_CONVERSA_ATIVA] = "true";
  process.env[ENV_WEBHOOK_ATIVO] = "true";
  process.env[ENV_APP_SECRET] = SEGREDO_META;
  process.env.AIONSCOPE_WHATSAPP_URL = "https://graph.exemplo.test/v21.0/123/messages";
  process.env.AIONSCOPE_WHATSAPP_TOKEN = "token-ficticio-zzteste";
  resetLimiteApi();
  pedidosIa = [];
  enviosWhats = [];
  __setFetchWhatsAppParaTestes(async (_url, init) => {
    const corpo = JSON.parse(String(init?.body)) as { to: string; text?: { body: string } };
    enviosWhats.push({ to: corpo.to, texto: corpo.text?.body ?? "" });
    return new Response("{}", { status: 200 });
  });
  getDb().exec(`
    DELETE FROM whatsapp_webhook_mensagem;
    DELETE FROM bot_conversa;
    DELETE FROM bot_conversa_contador;
    DELETE FROM bot_usuario_setor;
    DELETE FROM bot_usuario;
    DELETE FROM pbi_cache;
  `);
});

function pessoa(telefone: string, setorCodigo = "ZZUT", setorNome = "UTI ZZTESTE") {
  const criado = criarUsuario({ nome: "Pessoa ZZTESTE", papel: "Solicitante assistencial", telefone, setor: setorNome });
  assert.equal(criado.ok, true);
  if (!criado.ok) return "";
  assert.equal(aplicarAcao(criado.data.id, { acao: "aprovar", papel: "Solicitante assistencial" }).ok, true);
  getDb()
    .prepare(
      `INSERT INTO bot_setor (codigo, nome, unidade, ativo, exportado_em)
       VALUES (?, ?, '', 1, '2026-01-01T00:00:00.000Z')
       ON CONFLICT(codigo) DO UPDATE SET nome = excluded.nome, ativo = 1`,
    )
    .run(setorCodigo, setorNome);
  getDb()
    .prepare("INSERT OR IGNORE INTO bot_usuario_setor (usuario_id, setor_codigo) VALUES (?, ?)")
    .run(criado.data.id, setorCodigo);
  return criado.data.id;
}

function osItem(numero: string, setor: string, extra: Record<string, unknown> = {}) {
  return {
    CodigoSerialOS: Number(numero),
    Empresa: "ZZ",
    OS: numero,
    Oficina: "ENGENHARIA CLINICA",
    Responsavel: "Responsavel ZZTESTE",
    Tipo: "Corretiva",
    Prioridade: "Alta",
    TipoDeManutencao: "CORRETIVA",
    SituacaoDaOS: "Aberta",
    ComplexidadeDaOS: "",
    PlanoDeManutencao: "",
    Tag: `ZZ-${numero}`,
    Equipamento: "Monitor ZZ",
    Modelo: "M1",
    Fabricante: "F1",
    Setor: setor,
    CentroDeCusto: "",
    Abertura: "01/12/2026 08:00:00",
    Parada: "",
    Funcionamento: "",
    Fechamento: "",
    Ocorrencia: "",
    Causa: "",
    Pendencia: "",
    PendenciaAberta: "",
    Requisitante: "Solicitante ZZTESTE",
    TecnicoResolvedor: "Tecnico ZZTESTE",
    ...extra,
  };
}

function gravarCopia(resource: string, data: unknown) {
  const agora = Date.now();
  getDb()
    .prepare(
      `INSERT INTO pbi_cache (
         cache_key, resource, query, payload, fetched_at, last_attempt_at, last_error_at, last_access_at
       ) VALUES (?, ?, 'dataInicio=2026-01-01T00:00:00&dataFim=2027-12-31T23:59:59', ?, ?, ?, NULL, ?)`,
    )
    .run(`${resource}:zz-ia`, resource, JSON.stringify({ data }), agora, agora, agora);
}

function respostaChat(mensagem: Record<string, unknown>, uso = { prompt_tokens: 11, completion_tokens: 7 }) {
  return new Response(JSON.stringify({ model: MODELO_PADRAO, choices: [{ message: mensagem }], usage: uso }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function chamada(nome: string, args: unknown) {
  return {
    role: "assistant",
    content: null,
    tool_calls: [{ id: "call_1", type: "function", function: { name: nome, arguments: JSON.stringify(args) } }],
  };
}

/** Mock da xAI: primeira chamada devolve a escolha de ferramenta; a segunda, a redação. */
function mockIa(escolha: Record<string, unknown> | null, redacao: string | null, opcoes: { status?: number; travar?: boolean } = {}) {
  let n = 0;
  __setFetchIaParaTestes(async (url, init) => {
    pedidosIa.push({ url: String(url), corpo: JSON.parse(String(init?.body)) as Record<string, unknown> });
    if (opcoes.travar) {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const erro = new Error("abortado");
          erro.name = "AbortError";
          reject(erro);
        });
      });
    }
    if (opcoes.status && opcoes.status !== 200) return new Response("{}", { status: opcoes.status });
    n += 1;
    if (n === 1) return respostaChat(escolha ?? { role: "assistant", content: "não sei" });
    return respostaChat({ role: "assistant", content: redacao ?? "" });
  });
}

function conteudosEnviados() {
  return JSON.stringify(pedidosIa.map((p) => p.corpo.messages));
}

test("escolha de ferramenta: consultar_os busca a OS e a redação vira a resposta, registrada", async () => {
  const usuarioId = pessoa("+55 11 90000-0110");
  gravarCopia("os-analitico", [osItem("12345", "UTI ZZTESTE")]);
  mockIa(chamada("consultar_os", { numero: "12345" }), "A OS 12345 está *aberta*, prioridade alta.");
  const r = await responderComIa("status da OS 12345", usuarioId, AGORA);
  assert.equal(r.origem, "ia");
  assert.equal(r.ferramenta, "consultar_os");
  assert.equal(r.texto, "A OS 12345 está *aberta*, prioridade alta.");
  assert.equal(pedidosIa.length, 2);
  assert.equal(pedidosIa[0]?.url, "https://api.x.ai/v1/chat/completions");
  assert.equal(pedidosIa[0]?.corpo.model, MODELO_PADRAO);
  assert.ok(Array.isArray(pedidosIa[0]?.corpo.tools));
  assert.equal(pedidosIa[0]?.corpo.max_tokens, undefined);
  assert.equal(pedidosIa[1]?.corpo.max_tokens, MAX_TOKENS_REDACAO);
  const segunda = JSON.stringify(pedidosIa[1]?.corpo.messages);
  assert.match(segunda, /12345/);
  assert.equal(r.tokensEntrada, 22);
  assert.equal(r.tokensSaida, 14);
});

test("parâmetros inválidos: ferramenta desconhecida, SQL, campo extra e número não numérico", () => {
  assert.equal(validarChamada("executar_sql", { sql: "select 1" }).ok, false);
  assert.equal(validarChamada("consultar_os", { numero: "12; DROP TABLE" }).ok, false);
  assert.equal(validarChamada("consultar_os", {}).ok, false);
  assert.equal(validarChamada("consultar_equipamento", {}).ok, false);
  assert.equal(validarChamada("listar_os_abertas", { sql: "x" }).ok, false);
  assert.equal(validarChamada("consultar_calibracao", { ano: 1900 }).ok, false);
  assert.equal(validarChamada("listar_os_abertas", "{nao json").ok, false);
  const ok = validarChamada("listar_os_abertas", { setor: "UTI", tipo: "corretiva" });
  assert.equal(ok.ok, true);
});

test("B-1: ferramenta inexistente ou argumentos inválidos caem no fallback, sem consultar e sem texto do modelo", async () => {
  const usuarioId = pessoa("+55 11 90000-0110");
  gravarCopia("os-analitico", [osItem("12345", "UTI ZZTESTE")]);

  mockIa(chamada("executar_sql", { sql: "select 1" }), "Texto redigido pelo modelo.");
  const sql = await responderComIa("status da OS 12345", usuarioId, AGORA);
  assert.equal(sql.origem, "fallback");
  assert.equal(sql.motivo, "ferramenta_desconhecida");
  assert.equal(sql.texto, MSG_IA_REGISTRADA);
  assert.equal(sql.ferramenta, null);
  assert.equal(pedidosIa.length, 1);

  pedidosIa = [];
  mockIa(chamada("consultar_os", { numero: "abc" }), "Texto redigido pelo modelo.");
  const invalido = await responderComIa("status da OS abc", usuarioId, AGORA);
  assert.equal(invalido.origem, "fallback");
  assert.equal(invalido.motivo, "parametro_invalido");
  assert.equal(invalido.texto, MSG_IA_REGISTRADA);
  assert.equal(pedidosIa.length, 1);
  assert.equal(JSON.stringify(pedidosIa).includes("Texto redigido pelo modelo."), false);
});

test("modelo sem ferramenta: diz que não encontrou, sem inventar", async () => {
  const usuarioId = pessoa("+55 11 90000-0110");
  mockIa({ role: "assistant", content: "Acho que está tudo certo." }, null);
  const r = await responderComIa("status da OS 12345", usuarioId, AGORA);
  assert.equal(r.texto, MSG_IA_NAO_ENCONTROU);
  assert.equal(pedidosIa.length, 1);
});

test("setor fora do vínculo: a ferramenta usa o recorte da API e não devolve a OS de outro setor", async () => {
  const usuarioId = pessoa("+55 11 90000-0110", "ZZUT", "UTI ZZTESTE");
  gravarCopia("os-analitico", [osItem("777", "CC ZZTESTE")]);
  mockIa(chamada("consultar_os", { numero: "777" }), "Não encontrei essa informação.");
  const r = await responderComIa("status da OS 777", usuarioId, AGORA);
  assert.equal(r.origem, "ia");
  const segunda = JSON.stringify(pedidosIa[1]?.corpo.messages);
  assert.equal(segunda.includes("CC ZZTESTE"), false);
  assert.match(segunda, /404|Não encontrei/);
});

test("falha do modelo (HTTP 500) vira a mensagem padrão", async () => {
  const usuarioId = pessoa("+55 11 90000-0110");
  mockIa(null, null, { status: 500 });
  const r = await responderComIa("status da OS 12345", usuarioId, AGORA);
  assert.equal(r.origem, "fallback");
  assert.equal(r.motivo, "http");
  assert.equal(r.texto, MSG_IA_REGISTRADA);
});

test("sem XAI_API_KEY vira a mensagem padrão e não chama a rede", async () => {
  const usuarioId = pessoa("+55 11 90000-0110");
  delete process.env[ENV_XAI_API_KEY];
  mockIa(chamada("consultar_os", { numero: "1" }), "x");
  const r = await responderComIa("status da OS 1", usuarioId, AGORA);
  assert.equal(r.origem, "fallback");
  assert.equal(r.motivo, "nao_configurado");
  assert.equal(pedidosIa.length, 0);
});

test("timeout vira a mensagem padrão", async () => {
  const usuarioId = pessoa("+55 11 90000-0110");
  mockIa(null, null, { travar: true });
  const r = await responderComIa("status da OS 12345", usuarioId, AGORA, 50);
  assert.equal(r.origem, "fallback");
  assert.equal(r.motivo, "timeout");
  assert.equal(r.texto, MSG_IA_REGISTRADA);
});

test("flag desligada: não chama o modelo", async () => {
  const usuarioId = pessoa("+55 11 90000-0110");
  for (const valor of [undefined, "false", "TRUE", "1"]) {
    if (valor === undefined) delete process.env[ENV_IA_ATIVA];
    else process.env[ENV_IA_ATIVA] = valor;
    mockIa(chamada("consultar_os", { numero: "1" }), "x");
    const r = await responderComIa("status da OS 1", usuarioId, AGORA);
    assert.equal(r.origem, "desligada", String(valor));
  }
  assert.equal(pedidosIa.length, 0);
});

test("dados pessoais: CPF, telefone e e-mail da pergunta e nomes de pessoas dos dados não vão ao modelo", async () => {
  const usuarioId = pessoa("+55 11 90000-0110");
  gravarCopia("os-analitico", [osItem("12345", "UTI ZZTESTE")]);
  mockIa(chamada("consultar_os", { numero: "12345" }), "A OS 12345 está aberta. Contato: 529.982.247-25, (11) 90000-0110, zz@exemplo.test");
  const r = await responderComIa(
    "status da OS 12345, meu cpf 529.982.247-25, tel (11) 90000-0110, email zz@exemplo.test",
    usuarioId,
    AGORA,
  );
  const enviado = conteudosEnviados();
  for (const pessoal of ["529.982.247-25", "52998224725", "90000-0110", "900000110", "zz@exemplo.test", "Solicitante ZZTESTE", "Tecnico ZZTESTE", "Responsavel ZZTESTE"]) {
    assert.equal(enviado.includes(pessoal), false, pessoal);
  }
  for (const pessoal of ["529.982.247-25", "90000-0110", "zz@exemplo.test"]) {
    assert.equal(r.texto.includes(pessoal), false, pessoal);
  }
});

test("modelo configurável por AIONSCOPE_BOT_IA_MODELO; inválido cai no padrão", () => {
  assert.equal(modeloIa(), "grok-4.20-0309-non-reasoning");
  process.env[ENV_IA_MODELO] = "grok-4.7";
  assert.equal(modeloIa(), "grok-4.7");
  process.env[ENV_IA_MODELO] = "modelo com espaço";
  assert.equal(modeloIa(), MODELO_PADRAO);
});

function postWebhook(wamid: string, texto: string) {
  const payload = {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "0",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              messages: [{ from: CADASTRADO, id: wamid, timestamp: "1", type: "text", text: { body: texto } }],
            },
          },
        ],
      },
    ],
  };
  const corpo = JSON.stringify(payload);
  const assinatura = `sha256=${createHmac("sha256", SEGREDO_META).update(corpo, "utf8").digest("hex")}`;
  return webhook.POST(
    new Request("http://local/api/whatsapp/webhook", {
      method: "POST",
      headers: { "content-type": "application/json", "x-hub-signature-256": assinatura },
      body: corpo,
    }),
  );
}

function conversas() {
  return getDb()
    .prepare("SELECT decisao, resposta, modelo, tokens_entrada, tokens_saida FROM bot_conversa")
    .all() as Array<{ decisao: string; resposta: string | null; modelo: string | null; tokens_entrada: number | null; tokens_saida: number | null }>;
}

test("webhook: permitido com IA ligada responde e registra pela lógica da fase 2", async () => {
  pessoa("+55 11 90000-0110");
  gravarCopia("os-analitico", [osItem("12345", "UTI ZZTESTE")]);
  mockIa(chamada("consultar_os", { numero: "12345" }), "A OS 12345 está aberta.");
  assert.equal((await postWebhook("wamid.IA1", "status da OS 12345")).status, 200);
  assert.equal(enviosWhats.length, 1);
  assert.equal(enviosWhats[0]?.texto, "A OS 12345 está aberta.");
  const linhas = conversas();
  assert.equal(linhas.length, 1);
  assert.equal(linhas[0]?.decisao, "permitido");
  assert.equal(linhas[0]?.resposta, "A OS 12345 está aberta.");
  assert.equal(linhas[0]?.modelo, MODELO_PADRAO);
});

test("webhook: falha da IA responde a mensagem padrão e a pergunta continua registrada", async () => {
  pessoa("+55 11 90000-0110");
  mockIa(null, null, { status: 503 });
  assert.equal((await postWebhook("wamid.IA2", "status da OS 12345")).status, 200);
  assert.equal(enviosWhats.length, 1);
  assert.equal(enviosWhats[0]?.texto, MSG_IA_REGISTRADA);
  const linhas = conversas();
  assert.equal(linhas.length, 1);
  assert.equal(linhas[0]?.decisao, "permitido");
  assert.equal(linhas[0]?.resposta, MSG_IA_REGISTRADA);
  assert.equal(linhas[0]?.modelo, "fallback");
});

test("webhook: IA desligada mantém permitido sem resposta", async () => {
  pessoa("+55 11 90000-0110");
  delete process.env[ENV_IA_ATIVA];
  mockIa(chamada("consultar_os", { numero: "12345" }), "x");
  assert.equal((await postWebhook("wamid.IA3", "status da OS 12345")).status, 200);
  assert.equal(enviosWhats.length, 0);
  assert.equal(pedidosIa.length, 0);
  assert.equal(conversas()[0]?.resposta, null);
});
