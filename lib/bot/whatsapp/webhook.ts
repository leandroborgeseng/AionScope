/**
 * Webhook de entrada da WhatsApp Cloud API (Meta), direto, sem intermediário.
 * - GET de verificação: hub.mode=subscribe e hub.verify_token igual a AIONSCOPE_WHATSAPP_VERIFY_TOKEN.
 * - POST: assinatura X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(corpo cru, AIONSCOPE_WHATSAPP_APP_SECRET).
 * - Idempotente pelo wamid (migration 025, só o id e o horário).
 * - Só mensagens de texto recebidas. Status e eco são ignorados.
 * - A mensagem vai para a mesma triagem da fase 2 (`triar`), com a flag, os limites e a retenção dela.
 * - A resposta ao usuário sai por `enviarTextoWhatsApp` quando a triagem tem mensagem pronta
 *   (menu, fora de escopo, limite, não cadastrado, desativado) ou, em `permitido` com a IA
 *   ligada, quando o Grok redige a resposta (ou o fallback, se a IA falhar). Com a IA
 *   desligada, `permitido` fica registrado sem resposta automática.
 * O número do remetente só passa para a triagem, como no /conversa. Não vai para log.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { chaveLimite, consumirLimiteApi } from "@/lib/bot/api/limite";
import { MSG_BOT_DESATIVADO } from "@/lib/bot/mensagens";
import { normalizarTelefone } from "@/lib/bot/telefone";
import { identificarRemetente } from "@/lib/bot/usuarios";
import { conversaAtiva } from "@/lib/bot/conversa/config";
import { limparConversasSeDiaNovo } from "@/lib/bot/conversa/retencao";
import { triar } from "@/lib/bot/conversa/triagem";
import { getDb } from "@/lib/db/client";
import { registrarRespostaIa, responderComIa } from "@/lib/bot/ia/responder";
import { iaAtiva } from "@/lib/bot/ia/xai";
import { enviarTextoWhatsApp } from "./enviar";

export const ENV_WEBHOOK_ATIVO = "AIONSCOPE_WHATSAPP_WEBHOOK_ATIVO";
export const ENV_VERIFY_TOKEN = "AIONSCOPE_WHATSAPP_VERIFY_TOKEN";
export const ENV_APP_SECRET = "AIONSCOPE_WHATSAPP_APP_SECRET";

/** Corpo maior que isto não é um evento normal da Meta. */
export const LIMITE_CORPO_BYTES = 1_000_000;
const WAMID_MAX = 256;

export function webhookAtivo() {
  return process.env[ENV_WEBHOOK_ATIVO] === "true";
}

function igualConstante(a: string, b: string) {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ba.length !== bb.length) {
    // Mesmo custo de uma comparação, sem revelar o tamanho pelo atalho.
    timingSafeEqual(ba, ba);
    return false;
  }
  return timingSafeEqual(ba, bb);
}

export type ResultadoVerificacao = { status: number; corpo: string };

export function verificarAssinaturaWebhook(params: URLSearchParams): ResultadoVerificacao {
  if (!webhookAtivo()) return { status: 404, corpo: "" };
  const esperado = (process.env[ENV_VERIFY_TOKEN] ?? "").trim();
  const modo = params.get("hub.mode") ?? "";
  const token = params.get("hub.verify_token") ?? "";
  const desafio = params.get("hub.challenge") ?? "";
  if (!esperado || modo !== "subscribe" || !igualConstante(token, esperado)) return { status: 403, corpo: "" };
  return { status: 200, corpo: desafio };
}

export function assinaturaConfere(corpoCru: string, cabecalho: string | null) {
  const segredo = (process.env[ENV_APP_SECRET] ?? "").trim();
  if (!segredo || !cabecalho) return false;
  const m = /^sha256=([0-9a-f]{64})$/i.exec(cabecalho.trim());
  if (!m) return false;
  const calculada = createHmac("sha256", segredo).update(corpoCru, "utf8").digest("hex");
  return igualConstante(m[1]!.toLowerCase(), calculada);
}

export type MensagemTexto = { wamid: string; de: string; texto: string };

/** Extrai só mensagens de texto recebidas. Status, eco e outros tipos ficam de fora. */
export function extrairMensagensTexto(payload: unknown): MensagemTexto[] {
  const saida: MensagemTexto[] = [];
  if (!payload || typeof payload !== "object") return saida;
  const entradas = (payload as { entry?: unknown }).entry;
  if (!Array.isArray(entradas)) return saida;
  for (const entrada of entradas) {
    const mudancas = entrada && typeof entrada === "object" ? (entrada as { changes?: unknown }).changes : null;
    if (!Array.isArray(mudancas)) continue;
    for (const mudanca of mudancas) {
      if (!mudanca || typeof mudanca !== "object") continue;
      const campo = (mudanca as { field?: unknown }).field;
      if (campo !== undefined && campo !== "messages") continue;
      const valor = (mudanca as { value?: unknown }).value;
      if (!valor || typeof valor !== "object") continue;
      const mensagens = (valor as { messages?: unknown }).messages;
      if (!Array.isArray(mensagens)) continue;
      for (const msg of mensagens) {
        if (!msg || typeof msg !== "object") continue;
        const m = msg as { id?: unknown; from?: unknown; type?: unknown; text?: { body?: unknown } };
        if (m.type !== "text") continue;
        if (typeof m.id !== "string" || !m.id || m.id.length > WAMID_MAX) continue;
        if (typeof m.from !== "string" || !m.from) continue;
        const texto = m.text && typeof m.text.body === "string" ? m.text.body : "";
        saida.push({ wamid: m.id, de: m.from, texto });
      }
    }
  }
  return saida;
}

/** true quando o wamid é novo. false quando já foi recebido (reentrega da Meta). */
export function reservarWamid(wamid: string, agora = new Date()) {
  const info = getDb()
    .prepare("INSERT OR IGNORE INTO whatsapp_webhook_mensagem (wamid, recebido_em) VALUES (?, ?)")
    .run(wamid, agora.toISOString());
  return info.changes === 1;
}

/** Libera a reserva se o processamento falhou antes de concluir, para a reentrega da Meta ser tratada. */
export function liberarWamid(wamid: string) {
  getDb().prepare("DELETE FROM whatsapp_webhook_mensagem WHERE wamid = ?").run(wamid);
}

export type ResultadoMensagem = {
  decisao: string;
  respondeu: boolean;
  envioOk: boolean | null;
};

function textoDeResposta(corpo: Record<string, unknown>) {
  return typeof corpo.message === "string" && corpo.message.trim() ? corpo.message : null;
}

/** Cota técnica por pessoa, a mesma do /conversa. Acima dela, não tria nem responde. */
function cotaTecnicaEstourou(telefone: string) {
  const identificado = identificarRemetente(telefone);
  if (!identificado.ok) return false;
  return !consumirLimiteApi([chaveLimite("pessoa", identificado.usuarioId)]).permitido;
}

async function processarMensagemTextoBase(msg: MensagemTexto, agora = new Date()): Promise<ResultadoMensagem> {
  const telefone = normalizarTelefone(msg.de) ?? msg.de;
  let resposta: string | null;
  let decisao: string;
  if (!conversaAtiva()) {
    decisao = "desativado";
    resposta = MSG_BOT_DESATIVADO;
  } else if (cotaTecnicaEstourou(telefone)) {
    return { decisao: "cota_tecnica", respondeu: false, envioOk: null };
  } else {
    try {
      limparConversasSeDiaNovo(agora);
    } catch {
      /* a retenção não impede a triagem */
    }
    const resultado = triar({ telefone, pergunta: msg.texto }, agora);
    decisao = typeof resultado.corpo.decisao === "string" ? resultado.corpo.decisao : `http_${resultado.status}`;
    // 400 (pergunta vazia ou inválida) não tem mensagem para o usuário.
    resposta = resultado.status === 200 ? textoDeResposta(resultado.corpo) : null;
    if (decisao === "permitido" && iaAtiva()) {
      const registroId = typeof resultado.corpo.registroId === "string" ? resultado.corpo.registroId : "";
      const identificado = identificarRemetente(telefone);
      if (registroId && identificado.ok) {
        const ia = await responderComIa(msg.texto, identificado.usuarioId, agora);
        if (ia.origem !== "desligada" && ia.texto) {
          try {
            registrarRespostaIa(registroId, ia, agora);
          } catch {
            console.error("[bot-ia] falha ao registrar a resposta");
          }
          resposta = ia.texto;
        }
      }
    }
  }
  if (!resposta) return { decisao, respondeu: false, envioOk: null };
  const envio = await enviarTextoWhatsApp(msg.de, resposta);
  if (!envio.ok) console.warn(`[whatsapp-webhook] resposta não enviada: ${envio.erro}`);
  return { decisao, respondeu: true, envioOk: envio.ok };
}

type ProcessarMensagem = (msg: MensagemTexto, agora?: Date) => Promise<ResultadoMensagem>;
let processarMensagem: ProcessarMensagem = processarMensagemTextoBase;

export async function processarMensagemTexto(msg: MensagemTexto, agora = new Date()) {
  return processarMensagem(msg, agora);
}

export function __setProcessarMensagemParaTestes(fn: ProcessarMensagem | null) {
  processarMensagem = fn ?? processarMensagemTextoBase;
}

export type ResumoWebhook = {
  recebidas: number;
  duplicadas: number;
  resultados: ResultadoMensagem[];
};

export async function processarEventoWebhook(payload: unknown, agora = new Date()): Promise<ResumoWebhook> {
  const mensagens = extrairMensagensTexto(payload);
  const resumo: ResumoWebhook = { recebidas: mensagens.length, duplicadas: 0, resultados: [] };
  for (const msg of mensagens) {
    if (!reservarWamid(msg.wamid, agora)) {
      resumo.duplicadas += 1;
      continue;
    }
    try {
      resumo.resultados.push(await processarMensagem(msg, agora));
    } catch {
      console.error("[whatsapp-webhook] falha ao processar mensagem");
      try {
        liberarWamid(msg.wamid);
      } catch {
        /* a reentrega ainda pode falhar, mas não escondemos o erro original */
      }
    }
  }
  return resumo;
}
