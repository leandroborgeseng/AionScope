/**
 * Setor sem acento e sem caixa. Igualdade fecha um nome só.
 * Sem igualdade, a consulta entra como prefixo do nome oficial (a partir de 3
 * caracteres): `Centro Cirúrgico` casa `CENTRO CIRÚRGICO - 10A` e
 * `CENTRO CIRÚRGICO AMBULATORIAL - 97`, e não `FARMÁCIA SATÉLITE CENTRO CIRÚRGICO - 17B`.
 * Apelido (`bot_setor_apelido`) usa o nome-alvo com a mesma regra: `CC` →
 * `Centro Cirúrgico`. O código no começo ou no fim (`NOME - 10A`) também casa.
 * Vários alvos devolvem candidatos (até cinco) ou pedem um nome mais longo.
 */
import { json } from "./http";
import { normalizarChave } from "./chave";
import type { ApelidoSetor } from "./apelidos";

export const MSG_SETOR_NAO_ENCONTRADO = "setor não encontrado";
export const MSG_REFINAR = "Informe o nome do setor com mais detalhe.";
export const MSG_SETOR_CADASTRO = "Cadastre o setor deste usuário para consultar.";

export type CatalogoSetor = Map<string, Map<string, number>>;

export function catalogarNomes(nomes: Array<string | null | undefined>): CatalogoSetor {
  const vistos: CatalogoSetor = new Map();
  for (const bruto of nomes) {
    const nome = (bruto ?? "").trim();
    const chave = normalizarChave(nome);
    if (!chave) continue;
    const grupo = vistos.get(chave) ?? new Map<string, number>();
    grupo.set(nome, (grupo.get(nome) ?? 0) + 1);
    vistos.set(chave, grupo);
  }
  return vistos;
}

export function nomeExibicao(originais: Map<string, number>) {
  let escolhido = "";
  let vezes = -1;
  for (const [nome, n] of originais) {
    if (n > vezes || (n === vezes && nome.localeCompare(escolhido, "pt-BR") < 0)) {
      escolhido = nome;
      vezes = n;
    }
  }
  return escolhido.toLocaleUpperCase("pt-BR");
}

export type ResolvidoSetor =
  | { tipo: "ok"; chave: string; nome: string }
  | { tipo: "ambiguo"; candidatos: Array<{ ordem: number; setor: string }> }
  | { tipo: "refinar" }
  | { tipo: "nao_encontrado" };

const SUBSTRING_MIN = 3;

/**
 * Prefixo do nome oficial: a chave começa com a consulta e o próximo caractere
 * é fim, espaço ou hífen. `CENTRO CIRURGICO` casa o 10A e o 97, não a Farmácia 17B.
 */
export function casaPrefixoNomeOficial(consultaNorm: string, chaveNorm: string) {
  if (!consultaNorm || !chaveNorm) return false;
  if (chaveNorm === consultaNorm) return true;
  if (!chaveNorm.startsWith(consultaNorm)) return false;
  const seguinte = chaveNorm[consultaNorm.length] ?? "";
  return seguinte === " " || seguinte === "-";
}

/** Código curto no começo ou no fim (`NOME - 10A`, `19`, `87V`). Não trata o nome oficial como código. */
export function pareceCodigoSetor(token: string) {
  return /^[A-Z0-9]{1,8}$/.test(token);
}

export function casaCodigoNoNome(consultaNorm: string, chaveNorm: string) {
  if (!consultaNorm || !pareceCodigoSetor(consultaNorm)) return false;
  const partes = chaveNorm.split(" - ");
  if (partes.length < 2) return false;
  return partes[0] === consultaNorm || partes[partes.length - 1] === consultaNorm;
}

/**
 * Igualdade normalizada, senão prefixo do nome oficial (ou o código no fim/começo).
 * Consulta curta (CC) não varre o catálogo: o apelido é que expande o nome.
 * Código curto (`19`, `10A`) casa o token separado por hífen mesmo com menos de 3 letras.
 */
export function chavesQueCasam(consulta: string, catalogo: CatalogoSetor) {
  const q = normalizarChave(consulta);
  const hits = new Set<string>();
  if (!q) return hits;
  if (catalogo.has(q)) {
    hits.add(q);
    return hits;
  }
  for (const chave of catalogo.keys()) {
    if (casaCodigoNoNome(q, chave)) hits.add(chave);
  }
  if (hits.size > 0) return hits;
  if (q.length < SUBSTRING_MIN) return hits;
  for (const chave of catalogo.keys()) {
    if (casaPrefixoNomeOficial(q, chave)) hits.add(chave);
  }
  return hits;
}

export function resolverSetor(consulta: string, catalogo: CatalogoSetor, apelidos: ApelidoSetor[]): ResolvidoSetor {
  const q = normalizarChave(consulta);
  if (!q) return { tipo: "nao_encontrado" };
  const hits = chavesQueCasam(consulta, catalogo);
  for (const apelido of apelidos) {
    if (normalizarChave(apelido.apelido) !== q) continue;
    for (const chave of chavesQueCasam(apelido.nome, catalogo)) hits.add(chave);
  }
  if (hits.size === 0) return { tipo: "nao_encontrado" };
  if (hits.size > 5) return { tipo: "refinar" };
  if (hits.size === 1) {
    const chave = [...hits][0]!;
    return { tipo: "ok", chave, nome: nomeExibicao(catalogo.get(chave)!) };
  }
  const candidatos = [...hits]
    .map((chave) => ({ setor: nomeExibicao(catalogo.get(chave)!) }))
    .sort((a, b) => a.setor.localeCompare(b.setor, "pt-BR"))
    .map((item, indice) => ({ ordem: indice + 1, setor: item.setor }));
  return { tipo: "ambiguo", candidatos };
}

function expandirVinculos(vinculos: string[], catalogo: CatalogoSetor) {
  const hits = new Set<string>();
  for (const vinculo of vinculos) {
    const casou = chavesQueCasam(vinculo, catalogo);
    if (casou.size === 0) hits.add(vinculo);
    else for (const chave of casou) hits.add(chave);
  }
  return hits;
}

export type DecisaoSetor =
  | { tipo: "todos" }
  | { tipo: "chaves"; chaves: Set<string> }
  | { tipo: "nao_cadastrado" }
  | { tipo: "informe" }
  | { tipo: "nao_encontrado" }
  | { tipo: "ambiguo"; candidatos: Array<{ ordem: number; setor: string }> }
  | { tipo: "refinar" };

/**
 * Assistência: o parâmetro é ignorado; vale o vínculo pessoa-setor.
 * Gestão e manutenção: qualquer setor da cópia.
 * Outros papéis com vínculo: só esses setores. Sem vínculo: o parâmetro escolhe.
 */
export function decidirSetor(opts: {
  assistencial: boolean;
  gestao: boolean;
  vinculos: string[];
  consulta: string;
  nomesNaCopia: Array<string | null | undefined>;
  modo: "lista" | "unico";
  apelidos: ApelidoSetor[];
}): DecisaoSetor {
  const catalogo = catalogarNomes(opts.nomesNaCopia);
  const vinculos = [...new Set(opts.vinculos.map((nome) => normalizarChave(nome)).filter(Boolean))];

  if (opts.assistencial) {
    if (vinculos.length === 0) return { tipo: "nao_cadastrado" };
    const hits = expandirVinculos(vinculos, catalogo);
    if (hits.size === 0) return { tipo: "nao_cadastrado" };
    if (opts.modo === "unico" && hits.size > 1) {
      if (hits.size > 5) return { tipo: "refinar" };
      const candidatos = [...hits]
        .map((chave) => (catalogo.has(chave) ? nomeExibicao(catalogo.get(chave)!) : chave))
        .sort((a, b) => a.localeCompare(b, "pt-BR"))
        .map((setor, indice) => ({ ordem: indice + 1, setor }));
      return { tipo: "ambiguo", candidatos };
    }
    return { tipo: "chaves", chaves: hits };
  }

  const restringir = !opts.gestao && vinculos.length > 0;
  const ampliado = restringir ? expandirVinculos(vinculos, catalogo) : null;
  const efetivo: CatalogoSetor = new Map();
  if (ampliado) {
    for (const chave of ampliado) {
      const item = catalogo.get(chave);
      if (item) efetivo.set(chave, item);
    }
  } else {
    for (const [chave, item] of catalogo) efetivo.set(chave, item);
  }

  const consulta = opts.consulta.trim();
  if (!consulta) {
    if (opts.modo === "unico") return { tipo: "informe" };
    if (ampliado) return { tipo: "chaves", chaves: ampliado };
    return { tipo: "todos" };
  }

  const resolvido = resolverSetor(consulta, efetivo, opts.apelidos);
  if (resolvido.tipo === "ok") return { tipo: "chaves", chaves: new Set([resolvido.chave]) };
  if (resolvido.tipo === "ambiguo") return resolvido;
  if (resolvido.tipo === "refinar") return { tipo: "refinar" };
  return { tipo: "nao_encontrado" };
}

export function nomeDaChave(chave: string, nomes: Array<string | null | undefined>) {
  const catalogo = catalogarNomes(nomes);
  if (catalogo.has(chave)) return nomeExibicao(catalogo.get(chave)!);
  return chave;
}

/** Resposta pronta quando a decisão não é uma lista de chaves. `null` segue o fluxo. */
export function respostaDecisaoSetor(decisao: DecisaoSetor, base: Record<string, unknown> = {}) {
  if (decisao.tipo === "todos" || decisao.tipo === "chaves") return null;
  if (decisao.tipo === "nao_cadastrado") {
    return json(200, { ok: false, status: "setor_nao_cadastrado", message: MSG_SETOR_CADASTRO });
  }
  if (decisao.tipo === "informe") return json(400, { ok: false, message: "Informe o setor." });
  if (decisao.tipo === "nao_encontrado") {
    return json(404, { ok: false, status: "nao_encontrado", message: MSG_SETOR_NAO_ENCONTRADO, ...base });
  }
  if (decisao.tipo === "refinar") {
    return json(200, { ok: true, status: "refinar", message: MSG_REFINAR, ...base });
  }
  return json(200, { ok: true, status: "ambiguo", candidatos: decisao.candidatos, ...base });
}
