/**
 * Apelidos de setor da API do bot. Vivem em `bot_setor_apelido`
 * (apelido → nome canônico). A migration 019 grava CC → Centro Cirúrgico;
 * a 021 grava CME → CENTRAL DE MATERIAIS E ESTERILIZAÇÃO.
 * O alvo casa por igualdade ou, se esse nome não existir na cópia, por
 * prefixo do nome oficial: CENTRO CIRÚRGICO - 10A entra, a Farmácia 17B não.
 * Um apelido com mais de um nome fica ambíguo.
 */
import { getDb } from "@/lib/db/client";
import { normalizarChave } from "./chave";

export type ApelidoSetor = { apelido: string; nome: string };

/**
 * CTI no hospital é a UTI infantil. O alvo é o nome exato do Effort
 * (`UTI INFANTIL - 8`), mesmo quando o catálogo também tem UTI adulto
 * e mesmo quando a tabela já aponta CTI para outro setor.
 */
const APELIDOS_FIXOS: ApelidoSetor[] = [
  { apelido: "CTI", nome: "UTI INFANTIL - 8" },
  { apelido: "CTI infantil", nome: "UTI INFANTIL - 8" },
];

export function listarApelidos(): ApelidoSetor[] {
  const doBanco = getDb().prepare("SELECT apelido, nome FROM bot_setor_apelido ORDER BY apelido, nome").all() as ApelidoSetor[];
  const fixos = new Set(APELIDOS_FIXOS.map((item) => normalizarChave(item.apelido)));
  return [...doBanco.filter((item) => !fixos.has(normalizarChave(item.apelido))), ...APELIDOS_FIXOS];
}
