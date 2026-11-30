/**
 * Guardrail por regra: termo de Engenharia Clínica, número de OS, TAG
 * ou nome/apelido de setor do cadastro. Sem chamada a modelo.
 */
import { listarApelidos } from "@/lib/bot/api/apelidos";
import { normalizarChave } from "@/lib/bot/api/chave";
import { casaPrefixoNomeOficial } from "@/lib/bot/api/setor-match";
import type { VinculoSetor } from "@/lib/bot/api/setor-usuario";
import { papelAssistencial, papelGestao } from "@/lib/bot/api/acesso";
import { getDb } from "@/lib/db/client";
import { TERMOS_EC } from "./termos-ec";

type SetorCatalogo = { codigo: string; nome: string; chave: string; token: string };

const TOKEN_GENERICO = new Set([
  "CENTRO",
  "CENTRAL",
  "UNIDADE",
  "SALA",
  "BLOCO",
  "APOIO",
  "CASA",
  "ALA",
  "POSTO",
  "SERVICO",
  "SETOR",
  "AMBULATORIO",
  "ATENDIMENTO",
  "AREA",
  "NUCLEO",
  "ENFERMARIA",
]);

const MENU = new Set([
  "oi",
  "ola",
  "hey",
  "opa",
  "bom",
  "boa",
  "dia",
  "tarde",
  "noite",
  "madrugada",
  "e",
  "ai",
  "tudo",
  "bem",
  "ajuda",
  "help",
  "menu",
  "inicio",
  "por",
  "favor",
  "obrigado",
  "obrigada",
]);

function escapar(texto: string) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function contemFrase(texto: string, frase: string) {
  if (frase.length < 2) return false;
  return new RegExp(`(^|[^A-Z0-9])${escapar(frase)}([^A-Z0-9]|$)`).test(texto);
}

function contemTermo(texto: string, termo: string) {
  const chave = normalizarChave(termo);
  if (!chave) return false;
  if (chave.includes(" ")) return contemFrase(texto, chave);
  if (chave.length <= 3) return contemFrase(texto, chave);
  return new RegExp(`(^|[^A-Z0-9])${escapar(chave)}`).test(texto);
}

function catalogo(): SetorCatalogo[] {
  const linhas = getDb().prepare("SELECT codigo, nome FROM bot_setor WHERE ativo = 1").all() as Array<{
    codigo: string;
    nome: string;
  }>;
  return linhas
    .map((linha) => {
      const chave = normalizarChave(linha.nome);
      const token = chave.split(" ")[0] ?? "";
      return { codigo: linha.codigo.trim(), nome: linha.nome.trim(), chave, token };
    })
    .filter((linha) => linha.chave);
}

function citados(texto: string, setores: SetorCatalogo[]): SetorCatalogo[] {
  const achados = new Map<string, SetorCatalogo>();
  for (const setor of setores) {
    if (contemFrase(texto, setor.chave)) {
      achados.set(setor.codigo, setor);
      continue;
    }
    if (setor.token.length >= 3 && !TOKEN_GENERICO.has(setor.token) && contemFrase(texto, setor.token)) {
      achados.set(setor.codigo, setor);
    }
  }
  for (const apelido of listarApelidos()) {
    const ap = normalizarChave(apelido.apelido);
    if (ap.length < 2 || !contemFrase(texto, ap)) continue;
    const alvo = normalizarChave(apelido.nome);
    for (const setor of setores) {
      if (setor.chave === alvo || casaPrefixoNomeOficial(alvo, setor.chave)) achados.set(setor.codigo, setor);
    }
  }
  for (const setor of setores) {
    const codigo = normalizarChave(setor.codigo);
    if (!codigo || !/[A-Z]/.test(codigo)) continue;
    if (contemFrase(texto, codigo)) achados.set(setor.codigo, setor);
  }
  return [...achados.values()];
}

function usuarioTem(setor: SetorCatalogo, vinculos: VinculoSetor[]) {
  for (const vinculo of vinculos) {
    if (normalizarChave(vinculo.codigo) && normalizarChave(vinculo.codigo) === normalizarChave(setor.codigo)) return true;
    const nome = normalizarChave(vinculo.nome);
    if (!nome) continue;
    if (nome === setor.chave || casaPrefixoNomeOficial(nome, setor.chave) || casaPrefixoNomeOficial(setor.chave, nome)) {
      return true;
    }
  }
  return false;
}

export function chavePergunta(pergunta: string) {
  return normalizarChave(pergunta);
}

/** Saudação ou pedido de ajuda, sem outro assunto na mesma mensagem. */
export function ehMenu(pergunta: string) {
  const tokens = chavePergunta(pergunta)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0 || tokens.length > 8) return false;
  return tokens.every((token) => MENU.has(token));
}

export function temSinalEc(pergunta: string) {
  const texto = chavePergunta(pergunta);
  if (!texto) return false;
  if (TERMOS_EC.some((termo) => contemTermo(texto, termo))) return true;
  return citados(texto, catalogo()).length > 0;
}

/**
 * A pergunta cita setor do catálogo e nenhum deles é do usuário.
 * Gestão enxerga qualquer setor. Compras sem vínculo também.
 */
export function soSetorFora(pergunta: string, papel: string, vinculos: VinculoSetor[]) {
  if (papelGestao(papel)) return false;
  if (!papelAssistencial(papel) && vinculos.length === 0) return false;
  const lista = citados(chavePergunta(pergunta), catalogo());
  if (lista.length === 0) return false;
  return lista.every((setor) => !usuarioTem(setor, vinculos));
}
