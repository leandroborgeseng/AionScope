/**
 * Envio semanal. O destino é só RELATORIO_VENCIDOS_DESTINO.
 * A trava é a chave única do slot: a segunda instância não envia.
 */
import { getDb } from "@/lib/db/client";
import { ehCelularBrasil } from "@/lib/bot/telefone";
import {
  IDIOMA_MODELO_PADRAO,
  digitosDestino,
  enviarModeloWhatsApp,
  enviarTextoWhatsApp,
  type ResultadoWhatsApp,
  whatsappConfigurado,
} from "@/lib/bot/whatsapp/enviar";
import { paredeSaoPaulo } from "@/lib/pbi/dates";
import { chaveSlot, relatorioAtivo } from "./vencidos-horario";
import { montarPrevia } from "./vencidos-leitura";
import { RESERVA_ORFA_MS, TETO_TENTATIVAS, concluirEnvio, lerSlot, podeRepetir, reclamarSlot, tocarSlot } from "./vencidos-slot";

export type Enviador = (destino: string, texto: string) => Promise<ResultadoWhatsApp>;

export type EnviadorModelo = (
  destino: string,
  nomeModelo: string,
  idioma: string,
  parametros: string[],
) => Promise<ResultadoWhatsApp>;

export type OpcoesEnvio = {
  agora?: Date;
  enviar?: Enviador;
  enviarModelo?: EnviadorModelo;
  destino?: string;
};

export const ENV_MODELO = "RELATORIO_VENCIDOS_MODELO";
export const ENV_MODELO_IDIOMA = "RELATORIO_VENCIDOS_MODELO_IDIOMA";

/** Nome do modelo aprovado na Meta. Vazio: comportamento antigo, só texto. */
export function modeloDoRelatorio() {
  const nome = (process.env[ENV_MODELO] ?? "").trim();
  if (!nome) return null;
  const idioma = (process.env[ENV_MODELO_IDIOMA] ?? "").trim() || IDIOMA_MODELO_PADRAO;
  return { nome, idioma };
}

/** Parâmetro único do modelo: curto, numa linha, sem quebra. */
export function resumoDoModelo(total: number, agora: Date) {
  const relogio = paredeSaoPaulo(agora);
  const dd = String(relogio.getDate()).padStart(2, "0");
  const mm = String(relogio.getMonth() + 1).padStart(2, "0");
  const quantidade = total === 1 ? "1 manutenção vencida" : `${total} manutenções vencidas`;
  return `${quantidade} — semana de ${dd}/${mm}`;
}

export type ResultadoEnvio =
  | { enviou: false; motivo: "desligado" | "fora_de_horario" | "sem_destino" | "sem_whatsapp" | "copia" | "slot_ocupado" }
  | { enviou: false; motivo: "erro"; slot: string; erro: string }
  | { enviou: true; slot: string; partes: number };

export function destinoFixo() {
  const valor = (process.env.RELATORIO_VENCIDOS_DESTINO ?? "").trim();
  if (!ehCelularBrasil(valor)) return null;
  return valor;
}

/** O argumento não escolhe o número. Vale só a env. */
export function destinoDoRelatorio(_pedido?: string) {
  return destinoFixo();
}

export function mascararTelefoneAuditoria(telefone: string) {
  const digitos = digitosDestino(telefone);
  const ultimos = digitos.slice(-4);
  if (ultimos.length < 4) return "***-****-****";
  return `***-****-${ultimos}`;
}

function conflito(err: unknown) {
  if (!err || typeof err !== "object" || !("code" in err)) return false;
  return String(err.code).startsWith("SQLITE_CONSTRAINT");
}

export function reservarSlot(slot: string, telefoneMascarado: string, agora = new Date()) {
  const db = getDb();
  const gravar = db.transaction(() => {
    db.prepare(
      `INSERT INTO relatorio_vencidos_envio (slot, criado_em, partes, status, erro, telefone_mascarado)
       VALUES (?, ?, 0, 'reservado', NULL, ?)`,
    ).run(slot, agora.toISOString(), telefoneMascarado);
  });
  try {
    gravar.immediate();
    return true;
  } catch (err) {
    if (conflito(err)) return false;
    throw err;
  }
}

const DESTINO_INVALIDO = "Destino inválido.";

/** Grava o motivo sem o número. Não reabre um envio já concluído. */
function registrarDestinoInvalido(slot: string, agora: Date) {
  const db = getDb();
  const iso = agora.toISOString();
  const corte = new Date(agora.getTime() - RESERVA_ORFA_MS).toISOString();
  const mascara = "***-****-****";
  const gravar = db.transaction(() => {
    db.prepare(
      `INSERT INTO relatorio_vencidos_envio
         (slot, criado_em, atualizado_em, partes, status, erro, telefone_mascarado, tentativas)
       VALUES (?, ?, ?, 0, 'erro', ?, ?, 1)`,
    ).run(slot, iso, iso, DESTINO_INVALIDO, mascara);
  });
  try {
    gravar.immediate();
    return;
  } catch (err) {
    if (!conflito(err)) throw err;
  }
  db.prepare(
    `UPDATE relatorio_vencidos_envio
     SET status = 'erro',
         tentativas = tentativas + 1,
         atualizado_em = ?,
         erro = ?,
         telefone_mascarado = ?,
         partes = 0
     WHERE slot = ?
       AND tentativas < ?
       AND (
         status = 'erro'
         OR (status = 'reservado' AND (atualizado_em IS NULL OR atualizado_em <= ?))
       )`,
  ).run(iso, DESTINO_INVALIDO, mascara, slot, TETO_TENTATIVAS, corte);
}

function erroSeguro(mensagem: string, destino: string) {
  const digitos = digitosDestino(destino);
  let texto = mensagem;
  if (destino) texto = texto.split(destino).join("***");
  if (digitos.length >= 8) texto = texto.split(digitos).join("***");
  return texto.slice(0, 200);
}

export async function executarRelatorioVencidos(opts: OpcoesEnvio = {}): Promise<ResultadoEnvio> {
  const agora = opts.agora ?? new Date();
  if (!relatorioAtivo()) return { enviou: false, motivo: "desligado" };
  const slot = chaveSlot(agora);
  if (!slot) return { enviou: false, motivo: "fora_de_horario" };
  const ocupado = lerSlot(slot);
  if (ocupado && !podeRepetir(ocupado, agora)) return { enviou: false, motivo: "slot_ocupado" };
  const destino = destinoDoRelatorio(opts.destino);
  if (!destino) {
    registrarDestinoInvalido(slot, agora);
    return { enviou: false, motivo: "sem_destino" };
  }
  const enviar = opts.enviar ?? enviarTextoWhatsApp;
  if (!opts.enviar && !whatsappConfigurado()) return { enviou: false, motivo: "sem_whatsapp" };

  const previa = montarPrevia(agora);
  if (!previa.ok) return { enviou: false, motivo: "copia" };

  const mascara = mascararTelefoneAuditoria(destino);
  if (!reclamarSlot(slot, mascara, agora)) return { enviou: false, motivo: "slot_ocupado" };

  let enviadas = 0;
  const modelo = modeloDoRelatorio();
  if (modelo) {
    const enviarModelo = opts.enviarModelo ?? enviarModeloWhatsApp;
    let resultadoModelo: ResultadoWhatsApp;
    try {
      tocarSlot(slot, new Date(Math.max(Date.now(), agora.getTime())));
      resultadoModelo = await enviarModelo(destino, modelo.nome, modelo.idioma, [resumoDoModelo(previa.total, agora)]);
    } catch (err) {
      resultadoModelo = { ok: false, erro: err instanceof Error ? err.message : "Falha ao enviar." };
    }
    if (!resultadoModelo.ok) {
      const mensagem = erroSeguro(`modelo: ${resultadoModelo.erro}`, destino);
      concluirEnvio(slot, 0, "erro", mensagem, agora);
      return { enviou: false, motivo: "erro", slot, erro: mensagem };
    }
  }
  try {
    for (const parte of previa.partes) {
      tocarSlot(slot, new Date(Math.max(Date.now(), agora.getTime())));
      const resultado = await enviar(destino, parte);
      if (!resultado.ok) {
        if (modelo) {
          // O modelo já abriu o aviso. Texto recusado (fora da janela de 24h) não tenta de novo:
          // o slot fica `enviado` e a auditoria guarda o motivo.
          const mensagem = erroSeguro(`texto recusado após o modelo: ${resultado.erro}`, destino);
          concluirEnvio(slot, enviadas, "enviado", mensagem, agora);
          console.warn(`[relatorio-vencidos] texto recusado após o modelo slot=${slot} partes=${enviadas}`);
          return { enviou: true, slot, partes: enviadas };
        }
        concluirEnvio(slot, enviadas, "erro", erroSeguro(resultado.erro, destino), agora);
        return { enviou: false, motivo: "erro", slot, erro: erroSeguro(resultado.erro, destino) };
      }
      enviadas += 1;
      tocarSlot(slot, new Date(Math.max(Date.now(), agora.getTime())), enviadas);
    }
  } catch (err) {
    const mensagem = erroSeguro(err instanceof Error ? err.message : "Falha ao enviar.", destino);
    if (modelo) {
      const nota = `texto recusado após o modelo: ${mensagem}`.slice(0, 200);
      concluirEnvio(slot, enviadas, "enviado", nota, agora);
      return { enviou: true, slot, partes: enviadas };
    }
    concluirEnvio(slot, enviadas, "erro", mensagem, agora);
    return { enviou: false, motivo: "erro", slot, erro: mensagem };
  }
  concluirEnvio(slot, enviadas, "enviado", null, agora);
  console.log(`[relatorio-vencidos] enviado slot=${slot} partes=${enviadas}`);
  return { enviou: true, slot, partes: enviadas };
}

export async function dispararRelatorioVencidos(agora = new Date()) {
  try {
    return await executarRelatorioVencidos({ agora });
  } catch (err) {
    console.error("[relatorio-vencidos] falhou", err instanceof Error ? err.message : err);
    return { enviou: false as const, motivo: "erro" as const, slot: "", erro: "falha interna" };
  }
}
