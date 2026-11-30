import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { COOKIE_SESSAO_CONTRATOS, criarTokenSessao } from "@/lib/auth/contratos-sessao";
import { closeDbForTests, getDb } from "@/lib/db/client";
import { aplicarMigration022BotConversa } from "@/lib/db/migrations/022_bot_conversa";
import { resetLimiteApi } from "@/lib/bot/api/limite";
import { resetRecusaAuth } from "@/lib/bot/api/recusa";
import { BOT_TOKEN_ENV } from "@/lib/bot/api/token";
import { aplicarAcao, criarUsuario, excluirUsuario } from "@/lib/bot/usuarios";
import { mascararEmail } from "@/lib/bot/texto-livre";
import { mascararTelefone } from "@/lib/bot/telefone";
import {
  MSG_BOT_DESATIVADO,
  MSG_BOT_FORA_ESCOPO,
  MSG_BOT_LIMITE,
  MSG_BOT_MENU,
  MSG_BOT_NAO_CADASTRADO,
  MSG_BOT_SEM_RESPOSTA,
  MSG_BOT_SETOR_FORA,
  TEXTO_CONVITE_HISTORICO,
} from "@/lib/bot/mensagens";
import { ENV_CONVERSA_ATIVA, ENV_PERGUNTAS_DIA, ENV_PERGUNTAS_HORA, ENV_RETENCAO_DIAS, diasRetencao, limitesPergunta } from "@/lib/bot/conversa/config";
import { contarConversas, totalNaoCadastrado } from "@/lib/bot/conversa/gravar";
import { triar } from "@/lib/bot/conversa/triagem";
import { limparConversasExpiradas } from "@/lib/bot/conversa/retencao";
import { TERMOS_EC } from "@/lib/bot/conversa/termos-ec";
import * as health from "../../../app/api/bot/v1/health/route";
import * as usuario from "../../../app/api/bot/v1/usuario/route";
import * as triagem from "../../../app/api/bot/v1/conversa/triagem/route";
import * as respostaRota from "../../../app/api/bot/v1/conversa/[registroId]/resposta/route";
import * as historico from "../../../app/api/cadastros/bot-conversas/route";

const TOKEN = "token-ficticio-zzteste-0123456789abcd";
const AGORA = new Date("2026-06-15T15:00:00.000Z");
const FORA_ANTIGO = "Eu respondo só sobre Engenharia Clínica: equipamentos, OS, preventivas, calibração e cronograma do seu setor. Pode perguntar, por exemplo, o status da OS 12345.";
const LIMITE_ANTIGO = "Você atingiu o limite de perguntas. Tente de novo a partir de HH:MM.";
const RECUSAS = ["previsão do tempo", "me conta uma piada", "escreve um e-mail", "quanto custa o contrato"];
const PERMITIDAS = ["status da OS 12345", "quando calibra o monitor da UTI", "TAG 0045 tem preventiva?"];

let dir = "";
const envAntes = { ...process.env };

before(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "bot-fase2-"));
  process.env.DATABASE_PATH = path.join(dir, "teste.sqlite");
  closeDbForTests();
});

after(() => {
  closeDbForTests();
  process.env = envAntes;
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  process.env[BOT_TOKEN_ENV] = TOKEN;
  process.env[ENV_CONVERSA_ATIVA] = "true";
  process.env.CONTRATOS_ADMIN_PASSWORD = "senha-ficticia-de-teste";
  process.env.SESSION_SECRET = "s".repeat(40);
  delete process.env[ENV_PERGUNTAS_HORA];
  delete process.env[ENV_PERGUNTAS_DIA];
  delete process.env[ENV_RETENCAO_DIAS];
  resetLimiteApi();
  resetRecusaAuth();
  getDb().exec(`
    DELETE FROM bot_conversa;
    DELETE FROM bot_conversa_contador;
    DELETE FROM bot_api_auditoria;
    DELETE FROM bot_auditoria;
    DELETE FROM bot_usuario_setor;
    DELETE FROM bot_usuario;
  `);
});

function pessoa(telefone: string, papel = "Solicitante assistencial", nome = "Pessoa ZZTESTE") {
  const criado = criarUsuario({ nome, papel, telefone, setor: "UTI ZZTESTE" });
  assert.equal(criado.ok, true);
  if (!criado.ok) return "";
  const aprovado = aplicarAcao(criado.data.id, { acao: "aprovar", papel });
  assert.equal(aprovado.ok, true);
  getDb()
    .prepare(
      `INSERT INTO bot_setor (codigo, nome, unidade, ativo, exportado_em)
       VALUES ('ZZUT', 'UTI ZZTESTE', '', 1, '2026-01-01T00:00:00.000Z')
       ON CONFLICT(codigo) DO UPDATE SET nome = excluded.nome, ativo = 1`,
    )
    .run();
  getDb().prepare("INSERT OR IGNORE INTO bot_usuario_setor (usuario_id, setor_codigo) VALUES (?, 'ZZUT')").run(criado.data.id);
  return criado.data.id;
}

function pedidoTriagem(telefone: string, pergunta: string, token: string | null = TOKEN) {
  const headers = new Headers({ "content-type": "application/json" });
  if (token !== null) headers.set("authorization", `Bearer ${token}`);
  return new Request("http://local/api/bot/v1/conversa/triagem", {
    method: "POST",
    headers,
    body: JSON.stringify({ telefone, pergunta }),
  });
}

function pedidoResposta(registroId: string, body: unknown, token: string | null = TOKEN) {
  const headers = new Headers({ "content-type": "application/json" });
  if (token !== null) headers.set("authorization", `Bearer ${token}`);
  return new Request(`http://local/api/bot/v1/conversa/${registroId}/resposta`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

const corpoResposta = (parcial: Record<string, unknown> = {}) => ({
  resposta: "A OS 12345 ZZTESTE está aberta.",
  respondidaEm: new Date().toISOString(),
  tokensEntrada: 12,
  tokensSaida: 30,
  modelo: "modelo-zzteste",
  ...parcial,
});

function admin() {
  return { cookie: `${COOKIE_SESSAO_CONTRATOS}=${criarTokenSessao()}` };
}

test("textos aprovados são literais", () => {
  assert.equal(
    MSG_BOT_FORA_ESCOPO,
    "Posso ajudar só com informações dos equipamentos do seu setor: ordens de serviço, preventivas, calibração e segurança elétrica. Pode reformular a pergunta sobre um desses assuntos?",
  );
  assert.equal(
    MSG_BOT_LIMITE,
    "Você chegou ao limite de perguntas por agora (10 por hora e 30 por dia). Tente de novo mais tarde. Se for urgente, fale com a Engenharia Clínica.",
  );
  assert.equal(
    MSG_BOT_NAO_CADASTRADO,
    "Este número não está cadastrado para consultas. Para pedir acesso, fale com a Engenharia Clínica.",
  );
  assert.equal(
    MSG_BOT_DESATIVADO,
    "O atendimento automático está indisponível no momento. Se for urgente, fale com a Engenharia Clínica.",
  );
  assert.equal(
    TEXTO_CONVITE_HISTORICO,
    "Este canal responde perguntas sobre os equipamentos do seu setor (ordens de serviço, preventivas, calibração e segurança elétrica). Cada pessoa pode fazer até 10 perguntas por hora e 30 por dia. As perguntas e respostas ficam registradas por 1 ano, para controle e melhoria do serviço, e só os administradores têm acesso.",
  );
  assert.equal(MSG_BOT_SETOR_FORA, "Esse setor não está no seu cadastro.");
  assert.equal(MSG_BOT_SEM_RESPOSTA, "sem resposta");
  assert.equal(MSG_BOT_FORA_ESCOPO.includes(FORA_ANTIGO), false);
  assert.equal(MSG_BOT_LIMITE.includes("a partir de"), false);
  const termos = TERMOS_EC as readonly string[];
  assert.equal(termos.includes("os"), false);
  assert.equal(termos.includes("ordem de servico"), true);
  assert.equal(termos.includes("setor"), false);
  assert.equal(termos.includes("tag"), false);
  assert.equal(termos.includes("preventiva"), true);
  assert.equal(termos.includes("seguranca eletrica"), true);
});

test("F2-A1 flag desligada responde 503 e não grava", async () => {
  delete process.env[ENV_CONVERSA_ATIVA];
  pessoa("+55 11 90000-0101");
  const antes = {
    conversa: contarConversas(),
    auditoria: (getDb().prepare("SELECT COUNT(*) n FROM bot_auditoria").get() as { n: number }).n,
    api: (getDb().prepare("SELECT COUNT(*) n FROM bot_api_auditoria").get() as { n: number }).n,
    contador: totalNaoCadastrado(),
  };
  const off = await triagem.POST(pedidoTriagem("+55 11 90000-0101", "status da OS 12345"));
  const json = (await off.json()) as { decisao: string; message: string };
  assert.equal(off.status, 503);
  assert.equal(json.decisao, "desativado");
  assert.equal(json.message, MSG_BOT_DESATIVADO);
  assert.equal(contarConversas(), antes.conversa);
  assert.equal((getDb().prepare("SELECT COUNT(*) n FROM bot_auditoria").get() as { n: number }).n, antes.auditoria);
  assert.equal((getDb().prepare("SELECT COUNT(*) n FROM bot_api_auditoria").get() as { n: number }).n, antes.api);
  assert.equal(totalNaoCadastrado(), antes.contador);

  process.env[ENV_CONVERSA_ATIVA] = "false";
  const falso = await triagem.POST(pedidoTriagem("+55 11 90000-0101", "status da OS 12345"));
  assert.equal(falso.status, 503);
  assert.equal(((await falso.json()) as { message: string }).message, MSG_BOT_DESATIVADO);
  assert.equal(contarConversas(), 0);

  const saude = await health.GET(
    new Request("http://local/api/bot/v1/health", { headers: { authorization: `Bearer ${TOKEN}` } }),
  );
  assert.equal(saude.status, 200);
  const ficha = await usuario.GET(
    new Request("http://local/api/bot/v1/usuario", {
      headers: { authorization: `Bearer ${TOKEN}`, "x-bot-telefone": "+55 11 90000-0101" },
    }),
  );
  assert.equal(ficha.status, 200);
  assert.equal(((await ficha.json()) as { situacao: string }).situacao, "ativo");
});

test("F2-A2 telefone sem cadastro não entra no histórico", async () => {
  const fora = await triagem.POST(pedidoTriagem("+55 11 90000-0199", "status da OS 12345"));
  const json = (await fora.json()) as { decisao: string; message: string; registroId?: string };
  assert.equal(fora.status, 200);
  assert.equal(json.decisao, "nao_cadastrado");
  assert.equal(json.message, MSG_BOT_NAO_CADASTRADO);
  assert.equal(json.registroId, undefined);
  assert.equal(contarConversas(), 0);
  assert.equal(totalNaoCadastrado(), 1);
  const contador = JSON.stringify(getDb().prepare("SELECT * FROM bot_conversa_contador").all());
  assert.equal(contador.includes("900000199"), false);
  assert.equal(contador.includes("status da OS"), false);

  const id = pessoa("+55 11 90000-0198");
  getDb().prepare("UPDATE bot_usuario SET situacao = 'pendente' WHERE id = ?").run(id);
  const pendente = await triagem.POST(pedidoTriagem("+55 11 90000-0198", "TAG 0045"));
  assert.equal(((await pendente.json()) as { decisao: string }).decisao, "nao_cadastrado");
  assert.equal(contarConversas(), 0);
  assert.equal(totalNaoCadastrado(), 2);

  const inativoId = pessoa("+55 11 90000-0197");
  assert.equal(aplicarAcao(inativoId, { acao: "inativar" }).ok, true);
  const inativo = await triagem.POST(pedidoTriagem("+55 11 90000-0197", "preventiva da UTI"));
  assert.equal(((await inativo.json()) as { decisao: string }).decisao, "nao_cadastrado");
  assert.equal(contarConversas(), 0);
});

test("F2-A3 guardrail recusa os quatro exemplos", async () => {
  pessoa("+55 11 90000-0103");
  for (const pergunta of RECUSAS) {
    const resposta = await triagem.POST(pedidoTriagem("+55 11 90000-0103", pergunta));
    const json = (await resposta.json()) as { decisao: string; bloqueio: string; message: string; registroId: string };
    assert.equal(resposta.status, 200, pergunta);
    assert.equal(json.decisao, "fora_escopo", pergunta);
    assert.equal(json.bloqueio, "guardrail", pergunta);
    assert.equal(json.message, MSG_BOT_FORA_ESCOPO, pergunta);
    assert.notEqual(json.message, FORA_ANTIGO);
    const linha = getDb().prepare("SELECT bloqueio, decisao FROM bot_conversa WHERE id = ?").get(json.registroId) as {
      bloqueio: string;
      decisao: string;
    };
    assert.equal(linha.bloqueio, "guardrail");
    assert.equal(linha.decisao, "fora_escopo");
  }
});

test("F2-A4 sinal de EC permite e menu não chama modelo", async () => {
  pessoa("+55 11 90000-0104");
  for (const pergunta of PERMITIDAS) {
    const resposta = await triagem.POST(pedidoTriagem("+55 11 90000-0104", pergunta));
    const json = (await resposta.json()) as {
      decisao: string;
      permitido: boolean;
      registroId: string;
      setores: string[];
      permissoes: string[];
      bloqueio: string;
    };
    assert.equal(json.decisao, "permitido", pergunta);
    assert.equal(json.permitido, true, pergunta);
    assert.equal(json.bloqueio, "nenhum", pergunta);
    assert.equal(typeof json.registroId, "string");
    assert.equal(json.setores.includes("UTI ZZTESTE"), true, pergunta);
    assert.equal(json.permissoes.includes("os"), true);
    assert.equal(json.permissoes.includes("calibracao"), true);
  }

  for (const saudacao of ["oi", "ajuda", "bom dia", "Boa tarde!"]) {
    const resposta = await triagem.POST(pedidoTriagem("+55 11 90000-0104", saudacao));
    const json = (await resposta.json()) as { permitido: boolean; bloqueio: string; tipo: string; message: string; decisao: string };
    assert.equal(json.permitido, false, saudacao);
    assert.equal(json.bloqueio, "nenhum", saudacao);
    assert.equal(json.tipo, "menu", saudacao);
    assert.equal(json.decisao, "menu", saudacao);
    assert.equal(json.message, MSG_BOT_MENU, saudacao);
  }
  const junto = await triagem.POST(pedidoTriagem("+55 11 90000-0104", "oi, status da OS 12345"));
  assert.equal(((await junto.json()) as { decisao: string }).decisao, "permitido");
});

test("F2-A5 setor fora do cadastro", async () => {
  pessoa("+55 11 90000-0105");
  const resposta = await triagem.POST(
    pedidoTriagem("+55 11 90000-0105", "quando é a preventiva do Centro Cirúrgico?"),
  );
  const json = (await resposta.json()) as { decisao: string; bloqueio: string; message: string };
  assert.equal(json.decisao, "fora_escopo");
  assert.equal(json.bloqueio, "permissao");
  assert.equal(json.message, MSG_BOT_SETOR_FORA);
  const texto = JSON.stringify(json);
  assert.equal(texto.toLowerCase().includes("cirurgico"), false);
  assert.equal(texto.includes("OS"), false);

  const gestao = pessoa("+55 11 90000-0106", "Diretoria/Gestão", "Gestao ZZTESTE");
  assert.equal(gestao.length > 0, true);
  const livre = await triagem.POST(pedidoTriagem("+55 11 90000-0106", "quando é a preventiva do Centro Cirúrgico?"));
  assert.equal(((await livre.json()) as { decisao: string }).decisao, "permitido");
});

test("F2-A6 limite por hora e por dia, persistente, recusa não conta", async () => {
  pessoa("+55 11 90000-0110");
  for (let i = 0; i < 10; i++) {
    const passo = triar({ telefone: "+55 11 90000-0110", pergunta: `status da OS ${1000 + i}` }, AGORA);
    assert.equal(passo.corpo.decisao, "permitido", String(i));
  }
  const bloqueado = triar({ telefone: "+55 11 90000-0110", pergunta: "status da OS 1999" }, AGORA);
  assert.equal(bloqueado.corpo.decisao, "limite");
  assert.equal(bloqueado.corpo.bloqueio, "limite");
  assert.equal(bloqueado.corpo.message, MSG_BOT_LIMITE);
  assert.equal(String(bloqueado.corpo.message).includes("a partir de"), false);
  assert.notEqual(bloqueado.corpo.message, LIMITE_ANTIGO);

  closeDbForTests();
  resetLimiteApi();
  getDb();
  const depois = triar({ telefone: "+55 11 90000-0110", pergunta: "status da OS 1888" }, AGORA);
  assert.equal(depois.corpo.decisao, "limite");

  pessoa("+55 11 90000-0111");
  for (const pergunta of RECUSAS) {
    for (let i = 0; i < 4; i++) {
      const recusa = triar({ telefone: "+55 11 90000-0111", pergunta }, AGORA);
      assert.equal(recusa.corpo.decisao, "fora_escopo");
    }
  }
  for (let i = 0; i < 12; i++) {
    const menu = triar({ telefone: "+55 11 90000-0111", pergunta: "ajuda" }, AGORA);
    assert.equal(menu.corpo.decisao, "menu");
  }
  const ainda = triar({ telefone: "+55 11 90000-0111", pergunta: "status da OS 12345" }, AGORA);
  assert.equal(ainda.corpo.decisao, "permitido");

  process.env[ENV_PERGUNTAS_HORA] = "100";
  process.env[ENV_PERGUNTAS_DIA] = "30";
  pessoa("+55 11 90000-0112");
  for (let i = 0; i < 30; i++) {
    const passo = triar({ telefone: "+55 11 90000-0112", pergunta: `TAG ${i} tem preventiva?` }, AGORA);
    assert.equal(passo.corpo.decisao, "permitido", String(i));
  }
  const dia = triar({ telefone: "+55 11 90000-0112", pergunta: "TAG 99 tem preventiva?" }, AGORA);
  assert.equal(dia.corpo.decisao, "limite");
  assert.equal(dia.corpo.message, MSG_BOT_LIMITE);

  for (const invalido of ["", "0", "-1", "abc", "  8x"]) {
    process.env[ENV_PERGUNTAS_HORA] = invalido;
    process.env[ENV_PERGUNTAS_DIA] = invalido;
    assert.equal(limitesPergunta().hora, 10, invalido);
    assert.equal(limitesPergunta().dia, 30, invalido);
  }
  pessoa("+55 11 90000-0113");
  for (let i = 0; i < 10; i++) {
    assert.equal(triar({ telefone: "+55 11 90000-0113", pergunta: `status da OS ${3000 + i}` }, AGORA).corpo.decisao, "permitido");
  }
  assert.equal(triar({ telefone: "+55 11 90000-0113", pergunta: "status da OS 3099" }, AGORA).corpo.decisao, "limite");
});

test("F2-A7 resposta uma vez, 409, 404, 400 e sem resposta", async () => {
  pessoa("+55 11 90000-0107");
  const criada = await triagem.POST(pedidoTriagem("+55 11 90000-0107", "status da OS 12345"));
  const registroId = ((await criada.json()) as { registroId: string }).registroId;
  const ok = await respostaRota.POST(pedidoResposta(registroId, corpoResposta()), { params: Promise.resolve({ registroId }) });
  assert.equal(ok.status, 200);
  const deNovo = await respostaRota.POST(pedidoResposta(registroId, corpoResposta()), { params: Promise.resolve({ registroId }) });
  assert.equal(deNovo.status, 409);

  const inexistente = "11111111-1111-4111-8111-111111111111";
  const sumiu = await respostaRota.POST(pedidoResposta(inexistente, corpoResposta()), {
    params: Promise.resolve({ registroId: inexistente }),
  });
  assert.equal(sumiu.status, 404);

  const outra = await triagem.POST(pedidoTriagem("+55 11 90000-0107", "TAG 0045 tem preventiva?"));
  const idOntem = ((await outra.json()) as { registroId: string }).registroId;
  getDb().prepare("UPDATE bot_conversa SET criado_em = ? WHERE id = ?").run("2026-06-14T15:00:00.000Z", idOntem);
  const dia = await respostaRota.POST(pedidoResposta(idOntem, corpoResposta()), { params: Promise.resolve({ registroId: idOntem }) });
  assert.equal(dia.status, 404);
  const intacta = getDb().prepare("SELECT resposta FROM bot_conversa WHERE id = ?").get(idOntem) as { resposta: string | null };
  assert.equal(intacta.resposta, null);

  const terceira = await triagem.POST(pedidoTriagem("+55 11 90000-0107", "cronograma do setor"));
  const idToken = ((await terceira.json()) as { registroId: string }).registroId;
  const ruim = await respostaRota.POST(pedidoResposta(idToken, corpoResposta({ tokensEntrada: "dez", tokensSaida: 3 })), {
    params: Promise.resolve({ registroId: idToken }),
  });
  assert.equal(ruim.status, 400);
  const texto = await respostaRota.POST(pedidoResposta(idToken, corpoResposta({ tokensEntrada: "12" })), {
    params: Promise.resolve({ registroId: idToken }),
  });
  assert.equal(texto.status, 400);

  const listaCedo = await historico.GET(new Request("http://local/api/cadastros/bot-conversas", { headers: admin() }));
  const cedo = (await listaCedo.json()) as { data: Array<{ id: string; resposta: string | null; tempoRespostaSegundos: number | null }> };
  const aberta = cedo.data.find((linha) => linha.id === idToken);
  assert.equal(aberta?.resposta, null);

  getDb().prepare("UPDATE bot_conversa SET criado_em = ? WHERE id = ?").run(new Date(Date.now() - 11 * 60_000).toISOString(), idToken);
  const listaTarde = await historico.GET(new Request("http://local/api/cadastros/bot-conversas", { headers: admin() }));
  const tarde = (await listaTarde.json()) as {
    data: Array<{ id: string; resposta: string | null; tempoRespostaSegundos: number | null; tokensEntrada: number | null }>;
  };
  assert.equal(tarde.data.find((linha) => linha.id === idToken)?.resposta, MSG_BOT_SEM_RESPOSTA);
  const gravada = tarde.data.find((linha) => linha.id === registroId);
  assert.equal(gravada?.tokensEntrada, 12);
  assert.equal(typeof gravada?.tempoRespostaSegundos, "number");
});

test("F2-A8 histórico admin: 401, 403, campos e auditoria", async () => {
  const id = pessoa("+55 11 90000-0108", "Solicitante assistencial", "Ana ZZTESTE");
  await triagem.POST(pedidoTriagem("+55 11 90000-0108", "status da OS 12345"));
  const sem = await historico.GET(new Request("http://local/api/cadastros/bot-conversas"));
  assert.equal(sem.status, 401);
  const forjado = await historico.GET(
    new Request("http://local/api/cadastros/bot-conversas", {
      headers: { cookie: `${COOKIE_SESSAO_CONTRATOS}=9999999999.forjadoforjadoforjadoforjado` },
    }),
  );
  assert.equal(forjado.status, 403);
  assert.equal(((await forjado.json()) as { message: string }).message, "Você não tem acesso a esta tela.");
  const antes = (getDb().prepare("SELECT COUNT(*) n FROM bot_auditoria WHERE acao = 'consulta' AND recurso = 'conversa'").get() as { n: number }).n;

  const lista = await historico.GET(new Request("http://local/api/cadastros/bot-conversas?bloqueio=nenhum", { headers: admin() }));
  assert.equal(lista.status, 200);
  const json = (await lista.json()) as {
    ok: boolean;
    total: number;
    data: Array<Record<string, unknown>>;
  };
  assert.equal(json.ok, true);
  assert.equal(json.total >= 1, true);
  const linha = json.data[0]!;
  assert.equal(linha.nome, "Ana ZZTESTE");
  assert.equal(linha.setor, "UTI ZZTESTE");
  assert.equal(linha.telefoneMascarado, mascararTelefone("+5511900000108"));
  assert.equal(String(linha.telefoneMascarado).includes("900000108"), false);
  assert.equal(typeof linha.perguntadoEm, "string");
  assert.equal(String(linha.pergunta).includes("OS"), true);
  assert.equal("resposta" in linha, true);
  assert.equal("respondidaEm" in linha, true);
  assert.equal("tokensEntrada" in linha, true);
  assert.equal("tokensSaida" in linha, true);
  assert.equal(linha.bloqueio, "nenhum");
  assert.equal(linha.usuarioId, id);
  const trilha = (getDb().prepare("SELECT COUNT(*) n FROM bot_auditoria WHERE acao = 'consulta' AND recurso = 'conversa'").get() as { n: number }).n;
  assert.equal(trilha, antes + 1);
  const corpoAuditoria = JSON.stringify(getDb().prepare("SELECT * FROM bot_auditoria").all());
  assert.equal(corpoAuditoria.includes("status da OS"), false);

  const filtro = await historico.GET(
    new Request(`http://local/api/cadastros/bot-conversas?pessoa=${id}&setor=UTI&de=2020-01-01&ate=2099-01-01`, { headers: admin() }),
  );
  assert.equal(filtro.status, 200);
  assert.equal(((await filtro.json()) as { total: number }).total >= 1, true);
});

test("F2-A9 máscara de telefone, CPF e e-mail antes de gravar", async () => {
  pessoa("+55 11 90000-0109");
  const pergunta = "status da OS 12345 fone 16 99000-1111 cpf 123.456.789-09 mail ana.zzteste@exemplo.invalid";
  const capturado: string[] = [];
  const original = {
    log: console.log,
    info: console.info,
    warn: console.warn,
    error: console.error,
    debug: console.debug,
  };
  const gravar = (metodo: keyof typeof original) => {
    console[metodo] = (...args: unknown[]) => {
      capturado.push(args.map((item) => (typeof item === "string" ? item : JSON.stringify(item))).join(" "));
    };
  };
  (Object.keys(original) as Array<keyof typeof original>).forEach(gravar);
  let registroId = "";
  try {
    const criada = await triagem.POST(pedidoTriagem("+55 11 90000-0109", pergunta));
    registroId = ((await criada.json()) as { registroId: string }).registroId;
    const resp = await respostaRota.POST(
      pedidoResposta(registroId, corpoResposta({ resposta: "retorno ana.zzteste@exemplo.invalid e 16 99000-1111" })),
      { params: Promise.resolve({ registroId }) },
    );
    assert.equal(resp.status, 200);
  } finally {
    console.log = original.log;
    console.info = original.info;
    console.warn = original.warn;
    console.error = original.error;
    console.debug = original.debug;
  }
  const linha = getDb().prepare("SELECT pergunta, resposta FROM bot_conversa WHERE id = ?").get(registroId) as {
    pergunta: string;
    resposta: string;
  };
  assert.equal(linha.pergunta.includes("[telefone]"), true);
  assert.equal(linha.pergunta.includes("[cpf]"), true);
  assert.equal(linha.pergunta.includes(mascararEmail("ana.zzteste@exemplo.invalid")), true);
  for (const trecho of ["990001111", "99000-1111", "123.456.789-09", "12345678909", "ana.zzteste", "exemplo.invalid"]) {
    assert.equal(linha.pergunta.includes(trecho), false, trecho);
    assert.equal(linha.resposta.includes(trecho), false, trecho);
  }
  const trilha = JSON.stringify(getDb().prepare("SELECT * FROM bot_auditoria").all()) + JSON.stringify(getDb().prepare("SELECT * FROM bot_api_auditoria").all());
  const logs = capturado.join("\n");
  for (const trecho of ["99000-1111", "123.456.789-09", "ana.zzteste@exemplo.invalid", "status da OS 12345 fone"]) {
    assert.equal(trilha.includes(trecho), false, trecho);
    assert.equal(logs.includes(trecho), false, trecho);
  }
});

test("F2-A10 retenção apaga e excluir cadastro apaga conversas", () => {
  const id = pessoa("+55 11 90000-0114");
  const outro = pessoa("+55 11 90000-0115", "Solicitante assistencial", "Outra ZZTESTE");
  const antiga = triar({ telefone: "+55 11 90000-0114", pergunta: "status da OS 1111" }, new Date("2024-01-01T15:00:00.000Z"));
  const recente = triar({ telefone: "+55 11 90000-0115", pergunta: "status da OS 2222" }, AGORA);
  assert.equal(antiga.corpo.decisao, "permitido");
  assert.equal(recente.corpo.decisao, "permitido");
  const apagados = limparConversasExpiradas(AGORA);
  assert.equal(apagados, 1);
  assert.equal(getDb().prepare("SELECT id FROM bot_conversa WHERE id = ?").get(antiga.corpo.registroId), undefined);
  assert.equal(getDb().prepare("SELECT id FROM bot_conversa WHERE id = ?").get(recente.corpo.registroId) != null, true);
  const trilha = getDb().prepare("SELECT acao, recurso, status FROM bot_auditoria WHERE recurso = 'conversa' AND acao = 'excluir'").get() as {
    acao: string;
    recurso: string;
    status: number;
  };
  assert.equal(trilha.status, 1);
  const texto = JSON.stringify(getDb().prepare("SELECT * FROM bot_auditoria").all());
  assert.equal(texto.includes("status da OS 1111"), false);

  process.env[ENV_RETENCAO_DIAS] = "0";
  assert.equal(diasRetencao(), 365);
  process.env[ENV_RETENCAO_DIAS] = "abc";
  assert.equal(diasRetencao(), 365);

  const mais = triar({ telefone: "+55 11 90000-0114", pergunta: "TAG 7 tem preventiva?" }, AGORA);
  assert.equal(excluirUsuario(id).ok, true);
  assert.equal((getDb().prepare("SELECT COUNT(*) n FROM bot_conversa WHERE usuario_id = ?").get(id) as { n: number }).n, 0);
  assert.equal((getDb().prepare("SELECT COUNT(*) n FROM bot_conversa WHERE usuario_id = ?").get(outro) as { n: number }).n, 1);
  assert.equal(mais.corpo.registroId == null, false);
});

test("F2-A11 POST 405 nas outras rotas, 401 sem Bearer e migration idempotente", async () => {
  const headers = { authorization: `Bearer ${TOKEN}` };
  const postHealth = await health.POST(new Request("http://local/api/bot/v1/health", { method: "POST", headers }));
  assert.equal(postHealth.status, 405);
  assert.equal(postHealth.headers.get("allow"), "GET");
  const postUsuario = await usuario.POST(
    new Request("http://local/api/bot/v1/usuario", { method: "POST", headers }),
  );
  assert.equal(postUsuario.status, 405);
  assert.equal(postUsuario.headers.get("allow"), "GET");

  const semBearer = await triagem.POST(pedidoTriagem("+55 11 90000-0101", "status da OS 12345", null));
  assert.equal(semBearer.status, 401);
  assert.equal(contarConversas(), 0);

  const getConversa = await triagem.GET(new Request("http://local/api/bot/v1/conversa/triagem", { headers }));
  assert.equal(getConversa.status, 405);
  assert.equal(getConversa.headers.get("allow"), "POST");

  delete process.env[BOT_TOKEN_ENV];
  const semToken = await triagem.POST(pedidoTriagem("+55 11 90000-0101", "status da OS 12345", null));
  assert.equal(semToken.status, 503);
  assert.equal(((await semToken.json()) as { message: string }).message, "API desativada.");

  process.env[BOT_TOKEN_ENV] = TOKEN;
  aplicarMigration022BotConversa(getDb());
  aplicarMigration022BotConversa(getDb());
  const n = getDb().prepare("SELECT COUNT(*) n FROM schema_migrations WHERE name = '022_bot_conversa'").get() as { n: number };
  assert.equal(n.n, 1);
});

test("A1 artigo os, setor sozinho e nome de setor ficam fora de escopo", async () => {
  pessoa("+55 11 90000-0120");
  const fora = [
    "previsão do tempo para os próximos dias",
    "me conta uma piada sobre os médicos",
    "escreve um e-mail para os diretores",
    "faz um poema sobre o setor",
    "quem ganhou a eleição na farmacia",
  ];
  for (const pergunta of fora) {
    const resposta = await triagem.POST(pedidoTriagem("+55 11 90000-0120", pergunta));
    const json = (await resposta.json()) as { decisao: string; bloqueio: string; message: string };
    assert.equal(json.decisao, "fora_escopo", pergunta);
    assert.equal(json.bloqueio, "guardrail", pergunta);
    assert.equal(json.message, MSG_BOT_FORA_ESCOPO, pergunta);
  }
  const dentro = [
    "status da OS 1234",
    "os 1234",
    "O.S. 1234",
    "OS nº 1234",
    "quando calibra o monitor da UTI",
    "TAG 0045 tem preventiva?",
    "HSJ-02932",
    "ordem de serviço do setor UTI ZZTESTE",
  ];
  for (const pergunta of dentro) {
    const resposta = await triagem.POST(pedidoTriagem("+55 11 90000-0120", pergunta));
    const json = (await resposta.json()) as { decisao: string; permitido: boolean };
    assert.equal(json.decisao, "permitido", pergunta);
    assert.equal(json.permitido, true, pergunta);
  }
});

test("M1 equipamento e corretiva passam e o artigo os continua fora", async () => {
  pessoa("+55 11 90000-0121");
  const dentro = [
    "a bomba de infusão do leito 3 parou",
    "o desfibrilador está com defeito",
    "o monitor quebrou",
    "abri um chamado pro ventilador",
  ];
  for (const pergunta of dentro) {
    const resposta = await triagem.POST(pedidoTriagem("+55 11 90000-0121", pergunta));
    const json = (await resposta.json()) as { decisao: string; permitido: boolean };
    assert.equal(json.decisao, "permitido", pergunta);
    assert.equal(json.permitido, true, pergunta);
  }
  const fora = [
    "previsão do tempo para os próximos dias",
    "me conta uma piada sobre os médicos",
    "escreve um e-mail para os diretores",
    "faz um poema sobre o setor",
    "quem ganhou a eleição na farmacia",
    "o monitoramento da previsão do tempo",
  ];
  for (const pergunta of fora) {
    const resposta = await triagem.POST(pedidoTriagem("+55 11 90000-0121", pergunta));
    const json = (await resposta.json()) as { decisao: string; bloqueio: string };
    assert.equal(json.decisao, "fora_escopo", pergunta);
    assert.equal(json.bloqueio, "guardrail", pergunta);
  }
});

test("B3 resposta com flag desligada responde 503 e não grava", async () => {
  pessoa("+55 11 90000-0122");
  const criada = await triagem.POST(pedidoTriagem("+55 11 90000-0122", "status da OS 1234"));
  const registroId = ((await criada.json()) as { registroId: string }).registroId;
  const linha = () =>
    getDb()
      .prepare("SELECT resposta, respondida_em, tokens_entrada, tokens_saida, modelo FROM bot_conversa WHERE id = ?")
      .get(registroId);
  const antes = linha();
  const auditoria = (getDb().prepare("SELECT COUNT(*) n FROM bot_api_auditoria").get() as { n: number }).n;

  delete process.env[ENV_CONVERSA_ATIVA];
  const ausente = await respostaRota.POST(pedidoResposta(registroId, corpoResposta()), {
    params: Promise.resolve({ registroId }),
  });
  const jsonAusente = (await ausente.json()) as { decisao: string; message: string };
  assert.equal(ausente.status, 503);
  assert.equal(jsonAusente.decisao, "desativado");
  assert.equal(jsonAusente.message, MSG_BOT_DESATIVADO);

  process.env[ENV_CONVERSA_ATIVA] = "false";
  const falso = await respostaRota.POST(pedidoResposta(registroId, corpoResposta({ resposta: "outra resposta ZZTESTE" })), {
    params: Promise.resolve({ registroId }),
  });
  const jsonFalso = (await falso.json()) as { decisao: string; message: string };
  assert.equal(falso.status, 503);
  assert.equal(jsonFalso.decisao, "desativado");
  assert.equal(jsonFalso.message, MSG_BOT_DESATIVADO);
  assert.deepEqual(linha(), antes);
  assert.equal((getDb().prepare("SELECT COUNT(*) n FROM bot_api_auditoria").get() as { n: number }).n, auditoria);

  process.env[ENV_CONVERSA_ATIVA] = "true";
  const ok = await respostaRota.POST(pedidoResposta(registroId, corpoResposta()), { params: Promise.resolve({ registroId }) });
  assert.equal(ok.status, 200);
  assert.equal((linha() as { resposta: string }).resposta.includes("OS 12345"), true);
});
