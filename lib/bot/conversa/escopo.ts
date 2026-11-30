/**
 * Guardrail por regra, sem chamada a modelo.
 * OS só com número de 3+ dígitos, sem substantivo em seguida.
 * TAG e patrimônio só com código. A permissão de setor só dispara
 * pelo nome completo, pelo código ou por apelido cadastrado.
 */
import { listarApelidos } from "@/lib/bot/api/apelidos";
import { normalizarChave } from "@/lib/bot/api/chave";
import { casaPrefixoNomeOficial } from "@/lib/bot/api/setor-match";
import type { VinculoSetor } from "@/lib/bot/api/setor-usuario";
import { papelAssistencial, papelGestao } from "@/lib/bot/api/acesso";
import { getDb } from "@/lib/db/client";
import { TERMOS_CORRETIVA, TERMOS_CORRETIVA_CADASTRO, TERMOS_EQUIPAMENTO } from "./termos-equipamento";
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

/** Palavra depois do número que ainda é a OS, não um substantivo ("os 3 filmes"). */
const SEGUIDOR_OS = new Set([
  "JA", "FOI", "ESTA", "ESTAO", "ABERTA", "ABERTO", "FECHADA", "FECHADO", "PENDENTE",
  "DO", "DA", "DE", "DOS", "DAS", "NO", "NA", "NOS", "NAS", "EM", "PARA", "PRA", "COM", "POR",
  "QUE", "E", "OU", "A", "O", "HOJE", "ONTEM", "AMANHA", "QUAL", "QUANDO", "ONDE", "COMO", "QUEM",
  "AINDA", "NAO", "SIM", "OK", "SERA", "VAI", "TEM",
]);
/** "TAG 0045" ou "patrimônio 8891". "tag de natal" não tem dígito. */
const TAG_COM_CODIGO = /(?:^|[^A-Z0-9])(?:TAG|PATRIMONIO)\s+[A-Z0-9-]*\d[A-Z0-9-]*/;
/** HSJ-02932 ou HSJ02932. */
const CODIGO_TAG = /(?:^|[^A-Z0-9])[A-Z]{2,6}-?\d{3,}(?=[^A-Z0-9]|$)/;
const STATUS_SETOR = ["COMO", "ESTA", "ESTAO", "PENDENTE", "STATUS", "SITUACAO", "QUANDO"];
const EQUIPAMENTO_AMBIGUO = new Set(["MONITOR"]);

function contemPalavraInteira(texto: string, termo: string) {
  const chave = normalizarChave(termo);
  if (!chave) return false;
  return contemFrase(texto, chave);
}

function temOsComNumero(original: string, texto: string) {
  if (/(?:^|[^A-Za-z0-9])O\s*\.\s*S\s*\.?\s*(?:N[º°oO.]?\s*)?\d{3,}(?!\d)/.test(original)) return true;
  if (/(?:^|[^A-Za-z0-9])OS\s+[nN][º°oO.]?\s*\d{3,}(?!\d)/.test(original)) return true;
  if (/(?:^|[^A-Z0-9])OS\s+\d{3,}(?!\d)/.test(original)) return true;
  for (const achado of texto.matchAll(/(?:^|[^A-Z0-9])OS\s+(\d{3,})(?!\d)(?:\s+([A-Z]+))?/g)) {
    const seguinte = achado[2];
    if (!seguinte || SEGUIDOR_OS.has(seguinte)) return true;
  }
  return false;
}

function temTagComCodigo(texto: string) {
  return TAG_COM_CODIGO.test(texto) || CODIGO_TAG.test(texto);
}

/** A palavra setor/setores e o nome completo (ou apelido) de um setor ativo. */
function setorComNome(texto: string) {
  if (!contemFrase(texto, "SETOR") && !contemFrase(texto, "SETORES")) return false;
  const setores = catalogo();
  if (setores.some((setor) => contemFrase(texto, setor.chave))) return true;
  for (const apelido of listarApelidos()) {
    const ap = normalizarChave(apelido.apelido);
    if (ap.length < 2 || !contemFrase(texto, ap)) continue;
    const alvo = normalizarChave(apelido.nome);
    if (setores.some((setor) => setor.chave === alvo || casaPrefixoNomeOficial(alvo, setor.chave))) return true;
  }
  return false;
}

function catalogo(): SetorCatalogo[] {
  const linhas = getDb().prepare("SELECT codigo, nome FROM bot_setor WHERE ativo = 1").all() as Array<{
    codigo: string;
    nome: string;
  }>;
  return linhas
    .map((linha) => {
      const chave = normalizarChave(linha.nome);
      return { codigo: linha.codigo.trim(), nome: linha.nome.trim(), chave, token: "" };
    })
    .filter((linha) => linha.chave);
}

const ANCORA_SETOR = new Set(["SETOR", "SETORES", "NO", "NA", "NOS", "NAS", "DO", "DA", "DOS", "DAS", "EM", "PARA", "PRA", "PRO", "AO", "AOS"]);

/** Nome completo ancorado (setor/no/da/…). Palavra solta de vocabulário não é setor. */
function nomeCompletoAncorado(texto: string, nome: string) {
  if (!nome || !contemFrase(texto, nome)) return false;
  if (!nome.includes(" ") && vocabularioDeSetor(nome)) return false;
  const ancora = [...ANCORA_SETOR].join("|");
  return new RegExp(`(?:^|[^A-Z0-9])(?:${ancora})\\s+${escapar(nome)}([^A-Z0-9]|$)`).test(texto);
}

function vocabularioDeSetor(nome: string) {
  const termos = [...TERMOS_EC, ...TERMOS_EQUIPAMENTO, ...TERMOS_CORRETIVA, "raio-x", "raio x", "respirador", "cama eletrica"];
  return termos.some((termo) => normalizarChave(termo) === nome);
}

function citados(texto: string, setores: SetorCatalogo[]): SetorCatalogo[] {
  const achados = new Map<string, SetorCatalogo>();
  for (const setor of setores) {
    if (nomeCompletoAncorado(texto, setor.chave)) achados.set(setor.codigo, setor);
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

function termoPresente(texto: string, termos: readonly string[]) {
  return termos.some((termo) => contemPalavraInteira(texto, termo));
}

function temEquipamentoClaro(texto: string) {
  if (TERMOS_EQUIPAMENTO.some((termo) => !EQUIPAMENTO_AMBIGUO.has(normalizarChave(termo)) && contemPalavraInteira(texto, termo))) {
    return true;
  }
  return temNomeNoParque(texto);
}

function temNomeNoParque(texto: string) {
  let linhas: Array<{ payload: string | null }> = [];
  try {
    linhas = getDb()
      .prepare("SELECT payload FROM pbi_cache WHERE resource IN ('equipamentos', 'cronograma')")
      .all() as Array<{ payload: string | null }>;
  } catch {
    return false;
  }
  for (const linha of linhas) {
    if (!linha.payload) continue;
    let data: unknown;
    try {
      data = (JSON.parse(linha.payload) as { data?: unknown }).data;
    } catch {
      continue;
    }
    if (!Array.isArray(data)) continue;
    for (const item of data) {
      const nome = normalizarChave((item as { Equipamento?: string }).Equipamento);
      if (!nome.includes(" ") || nome.length < 6 || !contemFrase(texto, nome)) continue;
      return true;
    }
  }
  return false;
}

function mencionaSetorDoUsuario(texto: string, vinculos: VinculoSetor[]) {
  if (vinculos.length === 0) return false;
  const setores = catalogo();
  for (const vinculo of vinculos) {
    const nome = normalizarChave(vinculo.nome);
    const codigo = normalizarChave(vinculo.codigo);
    if (nome && contemFrase(texto, nome)) return true;
    if (codigo && contemFrase(texto, codigo) && (/[A-Z]/.test(codigo) || codigo.length >= 2 || nomeCompletoAncorado(texto, codigo))) {
      return true;
    }
    const token = nome.split(" ")[0] ?? "";
    if (token.length >= 3 && !TOKEN_GENERICO.has(token) && contemFrase(texto, token) && casaPrefixoNomeOficial(token, nome)) {
      return true;
    }
    for (const apelido of listarApelidos()) {
      const ap = normalizarChave(apelido.apelido);
      if (ap.length < 2 || !contemFrase(texto, ap)) continue;
      const alvo = normalizarChave(apelido.nome);
      const codigoAlvo = alvo.split(" - ").pop() ?? "";
      if (codigo && codigoAlvo === codigo) return true;
      if (setores.some((setor) => (setor.chave === alvo || casaPrefixoNomeOficial(alvo, setor.chave)) && usuarioTem(setor, [vinculo]))) {
        return true;
      }
    }
  }
  return false;
}

function temStatus(texto: string) {
  return STATUS_SETOR.some((termo) => contemFrase(texto, termo));
}

export function temSinalEc(pergunta: string, vinculos: VinculoSetor[] = []) {
  const texto = chavePergunta(pergunta);
  if (!texto) return false;
  const os = temOsComNumero(pergunta, texto);
  const tag = temTagComCodigo(texto);
  const ecLivre = TERMOS_EC.some((termo) => {
    if (termo === "manutencao" || termo === "manutencoes") return false;
    return contemTermo(texto, termo);
  });
  const equipamento = temEquipamentoClaro(texto);
  const ambiguo = contemPalavraInteira(texto, "monitor");
  const corretiva = termoPresente(texto, TERMOS_CORRETIVA) || contemPalavraInteira(texto, "manutencao") || contemPalavraInteira(texto, "manutencoes");
  const setorUsuario = mencionaSetorDoUsuario(texto, vinculos);
  const cadastro = vinculos.length > 0 && termoPresente(texto, TERMOS_CORRETIVA_CADASTRO);
  if (os || tag || ecLivre || equipamento) return true;
  if (ambiguo && (corretiva || setorUsuario || os || tag)) return true;
  if (corretiva && (equipamento || ambiguo || os || tag || ecLivre || setorUsuario)) return true;
  if (setorUsuario && temStatus(texto)) return true;
  if (cadastro) return true;
  return setorComNome(texto);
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
