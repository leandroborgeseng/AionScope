/**
 * Resposta da IA para pergunta com triagem `permitido`.
 * 1ª chamada: o modelo escolhe uma ferramenta estruturada (ou nenhuma).
 * A ferramenta roda com o usuarioId da pessoa: mesmo recorte de setor da API do bot.
 * 2ª chamada: o modelo redige em português só com os dados devolvidos.
 * Qualquer falha (sem chave, timeout, erro, resposta vazia) vira a mensagem padrão.
 * A pergunta enviada ao modelo já vai mascarada (CPF, telefone, e-mail).
 */
import { mascararCorpoConversa } from "@/lib/bot/conversa/mascara";
import { registrarResposta } from "@/lib/bot/conversa/resposta";
import {
  FERRAMENTAS,
  dadosParaTexto,
  executarFerramenta,
  validarChamada,
  type NomeFerramenta,
} from "./ferramentas";
import { IaIndisponivel, TIMEOUT_PADRAO_MS, completarChat, iaAtiva, modeloIa, type MensagemChat } from "./xai";

export const MSG_IA_REGISTRADA =
  "Sua pergunta foi registrada e alguém da equipe da Engenharia Clínica vai responder.";
export const MSG_IA_NAO_ENCONTROU =
  "Não encontrei essa informação nos dados do AionScope. Sua pergunta ficou registrada para a equipe da Engenharia Clínica.";

export const LIMITE_RESPOSTA_WHATSAPP = 4096;

export type ResultadoIa = {
  texto: string;
  origem: "ia" | "fallback" | "desligada";
  motivo: string | null;
  ferramenta: NomeFerramenta | null;
  tokensEntrada: number;
  tokensSaida: number;
  modelo: string | null;
};

const SISTEMA_ESCOLHA =
  "Você atende a Engenharia Clínica de um hospital pelo WhatsApp. " +
  "Escolha UMA ferramenta para buscar os dados que respondem à pergunta. Não escreva SQL. " +
  "Use só os parâmetros listados na ferramenta. Não invente número de OS, TAG nem setor. " +
  "Se a pergunta não for sobre equipamentos, ordens de serviço, preventivas, calibração, segurança elétrica ou cronograma, não chame ferramenta. " +
  "Não peça nem repita CPF, telefone ou e-mail.";

const SISTEMA_REDACAO =
  "Responda em português do Brasil, curto (até 6 frases), só com os dados do JSON recebido. " +
  "Não invente número, data, equipamento ou setor. " +
  "Se o status não for 200, se vier vazio, ou se o JSON disser que não encontrou, diga que não encontrou essa informação. " +
  "Não cite CPF, telefone, e-mail nem nome de pessoas. Não use JSON na resposta. " +
  "Texto simples, pode usar *negrito* do WhatsApp.";

function cortar(texto: string) {
  const limpo = texto.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  if (limpo.length <= LIMITE_RESPOSTA_WHATSAPP) return limpo;
  return `${limpo.slice(0, LIMITE_RESPOSTA_WHATSAPP - 1)}…`;
}

function conteudoTexto(mensagem: MensagemChat) {
  return typeof mensagem.content === "string" ? mensagem.content : "";
}

function primeiraChamada(mensagem: MensagemChat) {
  const chamadas = Array.isArray(mensagem.tool_calls) ? mensagem.tool_calls : [];
  const chamada = chamadas[0];
  if (!chamada || !chamada.function) return null;
  return { id: chamada.id || "chamada_1", nome: chamada.function.name, argumentos: chamada.function.arguments };
}

function fallback(motivo: string, ferramenta: NomeFerramenta | null = null): ResultadoIa {
  return {
    texto: MSG_IA_REGISTRADA,
    origem: "fallback",
    motivo,
    ferramenta,
    tokensEntrada: 0,
    tokensSaida: 0,
    modelo: null,
  };
}

export async function responderComIa(
  pergunta: string,
  usuarioId: string,
  agora = new Date(),
  timeoutMs = TIMEOUT_PADRAO_MS,
): Promise<ResultadoIa> {
  if (!iaAtiva()) {
    return { ...fallback("desligada"), origem: "desligada", texto: "" };
  }
  const prazo = Date.now() + timeoutMs;
  const perguntaLimpa = mascararCorpoConversa(pergunta);
  let tokensEntrada = 0;
  let tokensSaida = 0;
  let ferramenta: NomeFerramenta | null = null;
  try {
    const escolha = await completarChat(
      [
        { role: "system", content: SISTEMA_ESCOLHA },
        { role: "user", content: perguntaLimpa },
      ],
      FERRAMENTAS,
      prazo - Date.now(),
    );
    tokensEntrada += escolha.tokensEntrada;
    tokensSaida += escolha.tokensSaida;
    const chamada = primeiraChamada(escolha.mensagem);
    if (!chamada) {
      return {
        texto: MSG_IA_NAO_ENCONTROU,
        origem: "ia",
        motivo: "sem_ferramenta",
        ferramenta: null,
        tokensEntrada,
        tokensSaida,
        modelo: escolha.modelo,
      };
    }
    const validacao = validarChamada(chamada.nome, chamada.argumentos);
    let resultadoTexto: string;
    if (!validacao.ok) {
      resultadoTexto = JSON.stringify({ status: 400, dados: { erro: "parâmetros inválidos" } });
    } else {
      ferramenta = validacao.nome;
      const resultado = await executarFerramenta(validacao.nome, validacao.parametros, usuarioId, agora);
      resultadoTexto = dadosParaTexto(resultado);
    }
    const redacao = await completarChat(
      [
        { role: "system", content: SISTEMA_REDACAO },
        { role: "user", content: perguntaLimpa },
        {
          role: "assistant",
          content: null,
          tool_calls: [
            {
              id: chamada.id,
              type: "function",
              function: { name: String(chamada.nome), arguments: typeof chamada.argumentos === "string" ? chamada.argumentos : JSON.stringify(chamada.argumentos ?? {}) },
            },
          ],
        },
        { role: "tool", tool_call_id: chamada.id, content: resultadoTexto },
      ],
      null,
      prazo - Date.now(),
    );
    tokensEntrada += redacao.tokensEntrada;
    tokensSaida += redacao.tokensSaida;
    const texto = cortar(mascararCorpoConversa(conteudoTexto(redacao.mensagem)));
    if (!texto) return fallback("resposta_vazia", ferramenta);
    return {
      texto,
      origem: "ia",
      motivo: validacao.ok ? null : "parametro_invalido",
      ferramenta,
      tokensEntrada,
      tokensSaida,
      modelo: redacao.modelo,
    };
  } catch (err) {
    const motivo = err instanceof IaIndisponivel ? err.motivo : "erro";
    return fallback(motivo, ferramenta);
  }
}

/** Grava a resposta pela mesma lógica da rota POST /conversa/{registroId}/resposta. */
export function registrarRespostaIa(registroId: string, resultado: ResultadoIa, agora = new Date()) {
  if (!resultado.texto) return null;
  return registrarResposta(
    registroId,
    {
      resposta: resultado.texto,
      respondidaEm: agora.toISOString(),
      tokensEntrada: resultado.tokensEntrada,
      tokensSaida: resultado.tokensSaida,
      modelo: (resultado.origem === "fallback" ? "fallback" : (resultado.modelo ?? modeloIa())).slice(0, 80),
    },
    agora,
  );
}
