/**
 * Gravação da conversa. O texto já entra mascarado.
 * Contam no limite só as linhas com decisao permitido.
 */
import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/db/client";
import { mascararCorpoConversa } from "./mascara";

export type Bloqueio = "nenhum" | "guardrail" | "permissao" | "limite";
export type DecisaoGravada = "permitido" | "fora_escopo" | "limite" | "menu";
export type TipoConversa = "pergunta" | "menu";

export type NovaConversa = {
  usuarioId: string;
  setor: string | null;
  pergunta: string;
  resposta: string | null;
  respondidaEm: string | null;
  bloqueio: Bloqueio;
  tipo: TipoConversa;
  decisao: DecisaoGravada;
  criadoEm: string;
};

export function inserirConversa(dados: NovaConversa) {
  const id = randomUUID();
  getDb()
    .prepare(
      `INSERT INTO bot_conversa (
         id, criado_em, usuario_id, setor, pergunta, resposta, respondida_em,
         tokens_entrada, tokens_saida, modelo, bloqueio, tipo, decisao
       ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, ?, ?)`,
    )
    .run(
      id,
      dados.criadoEm,
      dados.usuarioId,
      dados.setor,
      mascararCorpoConversa(dados.pergunta),
      dados.resposta == null ? null : mascararCorpoConversa(dados.resposta),
      dados.respondidaEm,
      dados.bloqueio,
      dados.tipo,
      dados.decisao,
    );
  return id;
}

export function contarPermitidas(usuarioId: string, desdeIso: string) {
  const linha = getDb()
    .prepare(
      `SELECT COUNT(*) n FROM bot_conversa
       WHERE usuario_id = ? AND decisao = 'permitido' AND criado_em >= ?`,
    )
    .get(usuarioId, desdeIso) as { n: number };
  return linha.n;
}

export function somarNaoCadastrado() {
  getDb()
    .prepare(
      `INSERT INTO bot_conversa_contador (motivo, total) VALUES ('nao_cadastrado', 1)
       ON CONFLICT(motivo) DO UPDATE SET total = total + 1`,
    )
    .run();
}

export function totalNaoCadastrado() {
  const linha = getDb().prepare("SELECT total FROM bot_conversa_contador WHERE motivo = 'nao_cadastrado'").get() as
    | { total: number }
    | undefined;
  return linha?.total ?? 0;
}

export function contarConversas() {
  return (getDb().prepare("SELECT COUNT(*) n FROM bot_conversa").get() as { n: number }).n;
}
