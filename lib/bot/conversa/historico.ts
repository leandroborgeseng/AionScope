/**
 * Lista do admin. Telefone sai mascarado. Nome vem do cadastro.
 * Sem resposta depois de 10 minutos aparece como "sem resposta".
 */
import { getDb } from "@/lib/db/client";
import { MSG_BOT_SEM_RESPOSTA } from "@/lib/bot/mensagens";
import { mascararTelefone } from "@/lib/bot/telefone";
import { diaSaoPaulo, inicioDiaSaoPaulo } from "./relogio";

const SEM_RESPOSTA_MS = 10 * 60 * 1000;
const BLOQUEIOS = new Set(["nenhum", "guardrail", "permissao", "limite"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIA = /^\d{4}-\d{2}-\d{2}$/;

type Linha = {
  id: string;
  criado_em: string;
  usuario_id: string;
  setor: string | null;
  pergunta: string;
  resposta: string | null;
  respondida_em: string | null;
  tokens_entrada: number | null;
  tokens_saida: number | null;
  bloqueio: string;
  modelo: string | null;
  nome: string;
  telefone_e164: string;
};

export type ResultadoLista =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; status: number; message: string };

function diaValido(valor: string | null) {
  if (valor == null || valor === "") return null;
  if (!DIA.test(valor)) return false;
  const [ano, mes, dia] = valor.split("-").map(Number);
  const probe = new Date(Date.UTC(ano!, (mes ?? 1) - 1, dia ?? 1, 15, 0, 0));
  return diaSaoPaulo(probe) === valor ? valor : false;
}

function fimExclusivo(dia: string) {
  const [ano, mes, d] = dia.split("-").map(Number);
  const ainda = new Date(Date.UTC(ano!, (mes ?? 1) - 1, d ?? 1, 15, 0, 0));
  const seguinte = new Date(ainda.getTime() + 86_400_000);
  return inicioDiaSaoPaulo(seguinte).toISOString();
}

export function tempoRespostaSegundos(criadoEm: string, respondidaEm: string | null) {
  if (!respondidaEm) return null;
  const ms = new Date(respondidaEm).getTime() - new Date(criadoEm).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  return Math.round(ms / 1000);
}

function respostaExibida(linha: Linha, agora: Date) {
  if (linha.resposta != null) return linha.resposta;
  if (agora.getTime() - new Date(linha.criado_em).getTime() >= SEM_RESPOSTA_MS) return MSG_BOT_SEM_RESPOSTA;
  return null;
}

export function listarConversas(params: URLSearchParams, agora = new Date()): ResultadoLista {
  const de = diaValido(params.get("de"));
  const ate = diaValido(params.get("ate"));
  if (de === false || ate === false) return { ok: false, status: 400, message: "Período inválido." };
  const bloqueio = params.get("bloqueio");
  if (bloqueio && !BLOQUEIOS.has(bloqueio)) return { ok: false, status: 400, message: "Bloqueio inválido." };
  const paginaBruta = params.get("pagina");
  const limiteBruto = params.get("limite");
  const pagina = paginaBruta == null || paginaBruta === "" ? 1 : Number(paginaBruta);
  const limite = limiteBruto == null || limiteBruto === "" ? 20 : Number(limiteBruto);
  if (!Number.isInteger(pagina) || pagina < 1 || pagina > 10_000) return { ok: false, status: 400, message: "Página inválida." };
  if (!Number.isInteger(limite) || limite < 1 || limite > 100) return { ok: false, status: 400, message: "Limite inválido." };

  const where: string[] = [];
  const valores: Array<string | number> = [];
  if (de) {
    where.push("c.criado_em >= ?");
    valores.push(inicioDiaSaoPaulo(new Date(`${de}T15:00:00.000Z`)).toISOString());
  }
  if (ate) {
    where.push("c.criado_em < ?");
    valores.push(fimExclusivo(ate));
  }
  const setor = params.get("setor")?.trim();
  if (setor) {
    where.push("c.setor IS NOT NULL AND instr(lower(c.setor), lower(?)) > 0");
    valores.push(setor.slice(0, 80));
  }
  const pessoa = params.get("pessoa")?.trim();
  if (pessoa) {
    if (UUID.test(pessoa)) {
      where.push("c.usuario_id = ?");
      valores.push(pessoa);
    } else {
      where.push("instr(lower(u.nome), lower(?)) > 0");
      valores.push(pessoa.slice(0, 80));
    }
  }
  if (bloqueio) {
    where.push("c.bloqueio = ?");
    valores.push(bloqueio);
  }
  const filtro = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const db = getDb();
  const total = (
    db.prepare(`SELECT COUNT(*) n FROM bot_conversa c JOIN bot_usuario u ON u.id = c.usuario_id ${filtro}`).get(...valores) as {
      n: number;
    }
  ).n;
  const linhas = db
    .prepare(
      `SELECT c.id, c.criado_em, c.usuario_id, c.setor, c.pergunta, c.resposta, c.respondida_em,
              c.tokens_entrada, c.tokens_saida, c.bloqueio, c.modelo, u.nome, u.telefone_e164
       FROM bot_conversa c
       JOIN bot_usuario u ON u.id = c.usuario_id
       ${filtro}
       ORDER BY c.criado_em DESC, c.id
       LIMIT ? OFFSET ?`,
    )
    .all(...valores, limite, (pagina - 1) * limite) as Linha[];

  return {
    ok: true,
    data: {
      data: linhas.map((linha) => ({
        id: linha.id,
        usuarioId: linha.usuario_id,
        telefoneMascarado: mascararTelefone(linha.telefone_e164),
        nome: linha.nome,
        setor: linha.setor,
        perguntadoEm: linha.criado_em,
        pergunta: linha.pergunta,
        resposta: respostaExibida(linha, agora),
        respondidaEm: linha.respondida_em,
        tempoRespostaSegundos: tempoRespostaSegundos(linha.criado_em, linha.respondida_em),
        tokensEntrada: linha.tokens_entrada,
        tokensSaida: linha.tokens_saida,
        bloqueio: linha.bloqueio,
        modelo: linha.modelo,
      })),
      pagina,
      limite,
      total,
    },
  };
}

export function registrarLeituraConversa(agora = new Date()) {
  getDb()
    .prepare(
      `INSERT INTO bot_auditoria (criado_em, usuario_id, ator, acao, recurso, status)
       VALUES (?, NULL, 'admin', 'consulta', 'conversa', 200)`,
    )
    .run(agora.toISOString());
}
