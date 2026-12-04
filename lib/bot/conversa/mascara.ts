/**
 * Máscara do texto livre antes de gravar.
 * Telefone e CPF usam a mesma regra da solicitação (N2/C3: [telefone] e [cpf]).
 * E-mail usa `mascararEmail`.
 */
import { mascararTelefoneCpf } from "@/lib/bot/api/solicitacao";
import { mascararEmail } from "@/lib/bot/texto-livre";

const EMAIL = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*/gi;

export function mascararCorpoConversa(bruto: string) {
  const texto = bruto.replace(/[\s\u00a0]+/g, " ").trim();
  const comEmail = texto.replace(EMAIL, (trecho) => mascararEmail(trecho.toLowerCase()));
  return mascararTelefoneCpf(comEmail);
}
