/**
 * Envio semanal. O destino é só RELATORIO_VENCIDOS_DESTINO.
 * A trava é a chave única do slot: a segunda instância não envia.
 */
import { getDb } from "@/lib/db/client";
import { digitosDestino, enviarTextoWhatsApp, type ResultadoWhatsApp, whatsappConfigurado } from "@/lib/bot/whatsapp/enviar";
import { chaveSlot, relatorioAtivo } from "./vencidos-horario";
import { montarPrevia } from "./vencidos-leitura";
import { concluirEnvio, lerSlot, podeRepetir, reclamarSlot, tocarSlot } from "./vencidos-slot";

export type Enviador = (destino: string, texto: string) => Promise<ResultadoWhatsApp>;

export type OpcoesEnvio = {
  agora?: Date;
  enviar?: Enviador;
  destino?: string;
};

export type ResultadoEnvio =
  | { enviou: false; motivo: "desligado" | "fora_de_horario" | "sem_destino" | "sem_whatsapp" | "copia" | "slot_ocupado" }
  | { enviou: false; motivo: "erro"; slot: string; erro: string }
  | { enviou: true; slot: string; partes: number };

export function destinoFixo() {
  const valor = (process.env.RELATORIO_VENCIDOS_DESTINO ?? "").trim();
  const digitos = digitosDestino(valor);
  if (digitos.length < 8 || digitos.length > 15) return null;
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
  if (!destino) return { enviou: false, motivo: "sem_destino" };
  const enviar = opts.enviar ?? enviarTextoWhatsApp;
  if (!opts.enviar && !whatsappConfigurado()) return { enviou: false, motivo: "sem_whatsapp" };

  const previa = montarPrevia(agora);
  if (!previa.ok) return { enviou: false, motivo: "copia" };

  const mascara = mascararTelefoneAuditoria(destino);
  if (!reclamarSlot(slot, mascara, agora)) return { enviou: false, motivo: "slot_ocupado" };

  let enviadas = 0;
  try {
    for (const parte of previa.partes) {
      tocarSlot(slot, new Date(Math.max(Date.now(), agora.getTime())));
      const resultado = await enviar(destino, parte);
      if (!resultado.ok) {
        concluirEnvio(slot, previa.partes.length, "erro", erroSeguro(resultado.erro, destino), agora);
        return { enviou: false, motivo: "erro", slot, erro: erroSeguro(resultado.erro, destino) };
      }
      enviadas += 1;
    }
  } catch (err) {
    const mensagem = erroSeguro(err instanceof Error ? err.message : "Falha ao enviar.", destino);
    concluirEnvio(slot, previa.partes.length, "erro", mensagem, agora);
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
