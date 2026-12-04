/**
 * Apaga conversas mais antigas que a retenção.
 * A contagem vai para bot_auditoria, sem o texto da pergunta ou da resposta.
 * Cópias antigas no B2 não são alcançadas por este prazo: o backup do volume
 * guarda o SQLite como estava no dia da cópia.
 */
import { aposExclusao, getDb } from "@/lib/db/client";
import { diasRetencao } from "./config";
import { diaSaoPaulo } from "./relogio";

let ultimoDia = "";

export function registrarLimpezaConversa(apagados: number, agora = new Date()) {
  if (apagados <= 0) return;
  getDb()
    .prepare(
      `INSERT INTO bot_auditoria (criado_em, usuario_id, ator, acao, recurso, status)
       VALUES (?, NULL, 'canal', 'excluir', 'conversa', ?)`,
    )
    .run(agora.toISOString(), apagados);
}

export function limparConversasExpiradas(agora = new Date()) {
  const corte = new Date(agora.getTime() - diasRetencao() * 86_400_000).toISOString();
  const db = getDb();
  const info = db.prepare("DELETE FROM bot_conversa WHERE criado_em < ?").run(corte);
  const apagados = info.changes;
  if (apagados > 0) {
    registrarLimpezaConversa(apagados, agora);
    aposExclusao(db);
  }
  return apagados;
}

/** Uma passagem por dia de Brasília, no processo. A contagem continua no banco. */
export function limparConversasSeDiaNovo(agora = new Date()) {
  const dia = diaSaoPaulo(agora);
  if (dia === ultimoDia) return 0;
  ultimoDia = dia;
  return limparConversasExpiradas(agora);
}
