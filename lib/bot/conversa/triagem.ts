/**
 * Triagem da pergunta, sem LLM. A flag desligada não grava nada.
 * Recusa (fora de escopo e menu) não entra no limite. Só decisao permitido conta.
 */
import { contextoBot } from "@/lib/bot/api/acesso";
import { permissoesPorPapel } from "@/lib/bot/permissoes";
import {
  MSG_BOT_FORA_ESCOPO,
  MSG_BOT_LIMITE,
  MSG_BOT_MENU,
  MSG_BOT_NAO_CADASTRADO,
  MSG_BOT_SETOR_FORA,
  MSG_JSON,
} from "@/lib/bot/mensagens";
import { normalizarTelefone } from "@/lib/bot/telefone";
import { identificarRemetente } from "@/lib/bot/usuarios";
import { limitesPergunta } from "./config";
import { ehMenu, soSetorFora, temSinalEc } from "./escopo";
import { contarPermitidas, inserirConversa, somarNaoCadastrado, type Bloqueio } from "./gravar";
import { inicioDiaSaoPaulo } from "./relogio";

const PERGUNTA_MAX = 2000;

export type ResultadoTriagem = { status: number; corpo: Record<string, unknown> };

function objeto(body: unknown): Record<string, unknown> | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  return body as Record<string, unknown>;
}

function setorDoMomento(usuarioId: string) {
  const ctx = contextoBot(usuarioId);
  if (ctx.setores.length) return ctx.setores.join(", ");
  return ctx.textoLivre;
}

function gravarBloqueio(
  usuarioId: string,
  pergunta: string,
  bloqueio: Bloqueio,
  decisao: "fora_escopo" | "limite",
  mensagem: string,
  agora: Date,
) {
  const iso = agora.toISOString();
  const registroId = inserirConversa({
    usuarioId,
    setor: setorDoMomento(usuarioId),
    pergunta,
    resposta: mensagem,
    respondidaEm: iso,
    bloqueio,
    tipo: "pergunta",
    decisao,
    criadoEm: iso,
  });
  return registroId;
}

export function triar(body: unknown, agora = new Date()): ResultadoTriagem {
  const dados = objeto(body);
  if (!dados) return { status: 400, corpo: { ok: false, message: MSG_JSON } };
  const telefone = typeof dados.telefone === "string" ? dados.telefone : "";
  const canonico = normalizarTelefone(telefone);
  const identificado = canonico ? identificarRemetente(canonico) : { ok: false as const, usuarioId: null };
  if (!identificado.ok || !identificado.usuarioId) {
    somarNaoCadastrado();
    return {
      status: 200,
      corpo: { ok: false, decisao: "nao_cadastrado", permitido: false, message: MSG_BOT_NAO_CADASTRADO },
    };
  }
  if (typeof dados.pergunta !== "string") return { status: 400, corpo: { ok: false, message: "Pergunta inválida." } };
  const pergunta = dados.pergunta.replace(/[\s\u00a0]+/g, " ").trim();
  if (!pergunta || pergunta.length > PERGUNTA_MAX || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(pergunta)) {
    return { status: 400, corpo: { ok: false, message: "Pergunta inválida." } };
  }

  const usuarioId = identificado.usuarioId;
  const ctx = contextoBot(usuarioId);
  const permissoes = permissoesPorPapel(ctx.papel, "ativo");
  const setores = ctx.setores.length ? ctx.setores : ctx.textoLivre ? [ctx.textoLivre] : [];

  if (ehMenu(pergunta)) {
    const iso = agora.toISOString();
    const registroId = inserirConversa({
      usuarioId,
      setor: setorDoMomento(usuarioId),
      pergunta,
      resposta: MSG_BOT_MENU,
      respondidaEm: iso,
      bloqueio: "nenhum",
      tipo: "menu",
      decisao: "menu",
      criadoEm: iso,
    });
    return {
      status: 200,
      corpo: {
        ok: true,
        decisao: "menu",
        permitido: false,
        bloqueio: "nenhum",
        tipo: "menu",
        registroId,
        message: MSG_BOT_MENU,
      },
    };
  }

  if (!temSinalEc(pergunta, ctx.vinculos)) {
    const registroId = gravarBloqueio(usuarioId, pergunta, "guardrail", "fora_escopo", MSG_BOT_FORA_ESCOPO, agora);
    return {
      status: 200,
      corpo: {
        ok: false,
        decisao: "fora_escopo",
        permitido: false,
        bloqueio: "guardrail",
        tipo: "pergunta",
        registroId,
        message: MSG_BOT_FORA_ESCOPO,
      },
    };
  }

  if (soSetorFora(pergunta, ctx.papel, ctx.vinculos)) {
    const registroId = gravarBloqueio(usuarioId, pergunta, "permissao", "fora_escopo", MSG_BOT_SETOR_FORA, agora);
    return {
      status: 200,
      corpo: {
        ok: false,
        decisao: "fora_escopo",
        permitido: false,
        bloqueio: "permissao",
        tipo: "pergunta",
        registroId,
        message: MSG_BOT_SETOR_FORA,
      },
    };
  }

  const limites = limitesPergunta();
  const naHora = contarPermitidas(usuarioId, new Date(agora.getTime() - 3_600_000).toISOString());
  const noDia = contarPermitidas(usuarioId, inicioDiaSaoPaulo(agora).toISOString());
  if (naHora >= limites.hora || noDia >= limites.dia) {
    const registroId = gravarBloqueio(usuarioId, pergunta, "limite", "limite", MSG_BOT_LIMITE, agora);
    return {
      status: 200,
      corpo: {
        ok: false,
        decisao: "limite",
        permitido: false,
        bloqueio: "limite",
        tipo: "pergunta",
        registroId,
        message: MSG_BOT_LIMITE,
      },
    };
  }

  const registroId = inserirConversa({
    usuarioId,
    setor: setorDoMomento(usuarioId),
    pergunta,
    resposta: null,
    respondidaEm: null,
    bloqueio: "nenhum",
    tipo: "pergunta",
    decisao: "permitido",
    criadoEm: agora.toISOString(),
  });
  return {
    status: 200,
    corpo: {
      ok: true,
      decisao: "permitido",
      permitido: true,
      bloqueio: "nenhum",
      tipo: "pergunta",
      registroId,
      setores,
      permissoes,
    },
  };
}
