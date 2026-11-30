/**
 * Uma resposta por registro, no mesmo dia de Brasília da pergunta.
 * Tokens têm de ser inteiros. O texto é mascarado antes de gravar.
 */
import { getDb } from "@/lib/db/client";
import { MSG_JSON } from "@/lib/bot/mensagens";
import { mascararCorpoConversa } from "./mascara";
import { diaSaoPaulo } from "./relogio";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RESPOSTA_MAX = 8000;

export type ResultadoResposta = { status: number; corpo: Record<string, unknown> };

function tokenInteiro(valor: unknown) {
  if (typeof valor !== "number" || !Number.isInteger(valor) || valor < 0 || valor > 10_000_000) return null;
  return valor;
}

function instante(valor: unknown) {
  if (typeof valor !== "string" || !valor.trim() || valor.length > 40) return null;
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return null;
  const ano = data.getUTCFullYear();
  if (ano < 2000 || ano > 2100) return null;
  return data.toISOString();
}

function modeloValido(valor: unknown) {
  if (typeof valor !== "string") return null;
  const texto = valor.trim();
  if (!texto || texto.length > 80) return null;
  if (/[\u0000-\u001F\u007F]/.test(texto)) return null;
  return texto;
}

export function registrarResposta(registroId: string, body: unknown, agora = new Date()): ResultadoResposta {
  if (!UUID.test(registroId)) return { status: 404, corpo: { ok: false } };
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { status: 400, corpo: { ok: false, message: MSG_JSON } };
  }
  const dados = body as Record<string, unknown>;
  const entrada = tokenInteiro(dados.tokensEntrada);
  const saida = tokenInteiro(dados.tokensSaida);
  if (entrada == null || saida == null) return { status: 400, corpo: { ok: false, message: "Tokens inválidos." } };
  const respondidaEm = instante(dados.respondidaEm);
  const modelo = modeloValido(dados.modelo);
  if (!respondidaEm || !modelo) return { status: 400, corpo: { ok: false, message: "Corpo inválido." } };
  if (typeof dados.resposta !== "string") return { status: 400, corpo: { ok: false, message: "Resposta inválida." } };
  const resposta = dados.resposta.replace(/[\s\u00a0]+/g, " ").trim();
  if (!resposta || resposta.length > RESPOSTA_MAX) return { status: 400, corpo: { ok: false, message: "Resposta inválida." } };

  const linha = getDb()
    .prepare("SELECT id, criado_em, decisao, resposta FROM bot_conversa WHERE id = ?")
    .get(registroId) as { id: string; criado_em: string; decisao: string; resposta: string | null } | undefined;
  if (!linha || linha.decisao !== "permitido") return { status: 404, corpo: { ok: false } };
  if (diaSaoPaulo(new Date(linha.criado_em)) !== diaSaoPaulo(agora)) return { status: 404, corpo: { ok: false } };
  if (linha.resposta != null) return { status: 409, corpo: { ok: false } };

  const info = getDb()
    .prepare(
      `UPDATE bot_conversa
       SET resposta = ?, respondida_em = ?, tokens_entrada = ?, tokens_saida = ?, modelo = ?
       WHERE id = ? AND decisao = 'permitido' AND resposta IS NULL`,
    )
    .run(mascararCorpoConversa(resposta), respondidaEm, entrada, saida, modelo, registroId);
  if (info.changes !== 1) return { status: 409, corpo: { ok: false } };
  return { status: 200, corpo: { ok: true, registroId } };
}
