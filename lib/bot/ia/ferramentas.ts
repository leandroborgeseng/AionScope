/**
 * Ferramentas estruturadas que o modelo pode escolher. Não há SQL livre.
 * Cada ferramenta chama a mesma função da API do bot v1, com o usuarioId da pessoa
 * identificada: o recorte de setor e papel é o mesmo da API e da triagem.
 * Parâmetros são validados aqui antes de qualquer consulta.
 */
import { consultarCalibracao } from "@/lib/bot/api/calibracao";
import { consultarCronograma } from "@/lib/bot/api/cronograma";
import { consultarEquipamento } from "@/lib/bot/api/equipamento";
import { consultarHistorico } from "@/lib/bot/api/historico";
import { consultarOsAbertas, consultarOsNumero } from "@/lib/bot/api/os";
import { mascararCorpoConversa } from "@/lib/bot/conversa/mascara";
import type { FerramentaChat } from "./xai";

export const NOMES_FERRAMENTAS = [
  "consultar_os",
  "listar_os_abertas",
  "consultar_equipamento",
  "consultar_cronograma",
  "consultar_calibracao",
  "consultar_historico_corretivas",
] as const;

export type NomeFerramenta = (typeof NOMES_FERRAMENTAS)[number];

const texto = (descricao: string) => ({ type: "string", description: descricao });

export const FERRAMENTAS: FerramentaChat[] = [
  {
    type: "function",
    function: {
      name: "consultar_os",
      description: "Situação e andamento de uma ordem de serviço pelo número.",
      parameters: {
        type: "object",
        properties: { numero: texto("Número da OS, só dígitos.") },
        required: ["numero"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "listar_os_abertas",
      description: "OS abertas da Engenharia Clínica, com resumo por prioridade. Pode filtrar por setor, TAG ou tipo corretiva.",
      parameters: {
        type: "object",
        properties: {
          setor: texto("Nome ou apelido do setor."),
          tag: texto("TAG do equipamento."),
          tipo: { type: "string", enum: ["corretiva"], description: "Só corretivas." },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "consultar_equipamento",
      description: "Ficha do equipamento pela TAG: últimas OS e próxima preventiva, calibração e segurança elétrica.",
      parameters: {
        type: "object",
        properties: { tag: texto("TAG do equipamento.") },
        required: ["tag"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "consultar_cronograma",
      description: "Cronograma de preventivas, calibração e segurança elétrica de um setor ou de uma TAG.",
      parameters: {
        type: "object",
        properties: { setor: texto("Nome ou apelido do setor."), tag: texto("TAG do equipamento.") },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "consultar_calibracao",
      description: "Calibrações de um setor, por mês, no ano informado.",
      parameters: {
        type: "object",
        properties: { setor: texto("Nome ou apelido do setor."), ano: { type: "integer", description: "Ano com 4 dígitos." } },
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "consultar_historico_corretivas",
      description: "Histórico de OS corretivas de um setor no ano informado.",
      parameters: {
        type: "object",
        properties: { setor: texto("Nome ou apelido do setor."), ano: { type: "integer", description: "Ano com 4 dígitos." } },
        additionalProperties: false,
      },
    },
  },
];

export type ParametrosValidados = { setor?: string; tag?: string; numero?: string; tipo?: "corretiva"; ano?: number };

export type Validacao =
  | { ok: true; nome: NomeFerramenta; parametros: ParametrosValidados }
  | { ok: false; motivo: "ferramenta_desconhecida" | "parametro_invalido" };

const PERMITIDOS: Record<NomeFerramenta, ReadonlyArray<keyof ParametrosValidados>> = {
  consultar_os: ["numero"],
  listar_os_abertas: ["setor", "tag", "tipo"],
  consultar_equipamento: ["tag"],
  consultar_cronograma: ["setor", "tag"],
  consultar_calibracao: ["setor", "ano"],
  consultar_historico_corretivas: ["setor", "ano"],
};

const OBRIGATORIOS: Partial<Record<NomeFerramenta, keyof ParametrosValidados>> = {
  consultar_os: "numero",
  consultar_equipamento: "tag",
};

function textoCurto(valor: unknown, max: number, padrao: RegExp) {
  if (typeof valor !== "string" && typeof valor !== "number") return null;
  const t = String(valor).replace(/\s+/g, " ").trim();
  if (!t || t.length > max || !padrao.test(t)) return null;
  return t;
}

const PADRAO_SETOR = /^[\p{L}\p{N} ./()&,'-]+$/u;
const PADRAO_TAG = /^[\p{L}\p{N} ./_-]+$/u;

export function validarChamada(nome: unknown, argumentos: unknown): Validacao {
  if (typeof nome !== "string" || !(NOMES_FERRAMENTAS as readonly string[]).includes(nome)) {
    return { ok: false, motivo: "ferramenta_desconhecida" };
  }
  const ferramenta = nome as NomeFerramenta;
  let args: unknown = argumentos;
  if (typeof args === "string") {
    try {
      args = args.trim() ? JSON.parse(args) : {};
    } catch {
      return { ok: false, motivo: "parametro_invalido" };
    }
  }
  if (args == null) args = {};
  if (typeof args !== "object" || Array.isArray(args)) return { ok: false, motivo: "parametro_invalido" };
  const bruto = args as Record<string, unknown>;
  const permitidos = PERMITIDOS[ferramenta];
  for (const chave of Object.keys(bruto)) {
    if (!(permitidos as readonly string[]).includes(chave)) return { ok: false, motivo: "parametro_invalido" };
  }
  const saida: ParametrosValidados = {};
  for (const chave of permitidos) {
    const valor = bruto[chave];
    if (valor === undefined || valor === null || valor === "") continue;
    if (chave === "setor") {
      const t = textoCurto(valor, 80, PADRAO_SETOR);
      if (!t) return { ok: false, motivo: "parametro_invalido" };
      saida.setor = t;
    } else if (chave === "tag") {
      const t = textoCurto(valor, 40, PADRAO_TAG);
      if (!t) return { ok: false, motivo: "parametro_invalido" };
      saida.tag = t;
    } else if (chave === "numero") {
      const t = textoCurto(valor, 20, /^\d+$/);
      if (!t) return { ok: false, motivo: "parametro_invalido" };
      saida.numero = t;
    } else if (chave === "tipo") {
      if (typeof valor !== "string" || valor.trim().toLowerCase() !== "corretiva") {
        return { ok: false, motivo: "parametro_invalido" };
      }
      saida.tipo = "corretiva";
    } else if (chave === "ano") {
      const n = typeof valor === "number" ? valor : typeof valor === "string" && /^\d{4}$/.test(valor.trim()) ? Number(valor) : NaN;
      if (!Number.isInteger(n) || n < 2000 || n > 2100) return { ok: false, motivo: "parametro_invalido" };
      saida.ano = n;
    }
  }
  const obrigatorio = OBRIGATORIOS[ferramenta];
  if (obrigatorio && saida[obrigatorio] === undefined) return { ok: false, motivo: "parametro_invalido" };
  return { ok: true, nome: ferramenta, parametros: saida };
}

const CAMPOS_PESSOAIS = new Set([
  "solicitante",
  "tecnico",
  "responsavel",
  "matriculatecnico",
  "matricularesponsavel",
  "requisitante",
  "telefone",
  "email",
  "cpf",
]);

const LIMITE_DADOS = 12_000;
const LISTA_MAX = 15;

/** Tira campos de pessoas e mascara CPF, telefone e e-mail em qualquer texto. Corta listas longas. */
export function limparDadosParaModelo(valor: unknown, profundidade = 0): unknown {
  if (profundidade > 8) return null;
  if (typeof valor === "string") return mascararCorpoConversa(valor);
  if (Array.isArray(valor)) {
    const cortada = valor.slice(0, LISTA_MAX).map((item) => limparDadosParaModelo(item, profundidade + 1));
    if (valor.length > LISTA_MAX) cortada.push(`(+${valor.length - LISTA_MAX} itens omitidos)`);
    return cortada;
  }
  if (valor && typeof valor === "object") {
    const saida: Record<string, unknown> = {};
    for (const [chave, item] of Object.entries(valor as Record<string, unknown>)) {
      if (CAMPOS_PESSOAIS.has(chave.toLowerCase())) continue;
      saida[chave] = limparDadosParaModelo(item, profundidade + 1);
    }
    return saida;
  }
  return valor;
}

export type ResultadoFerramenta = {
  status: number;
  dados: unknown;
};

function pedido(caminho: string, params: Record<string, string | undefined>) {
  const url = new URL(`http://interno${caminho}`);
  for (const [chave, valor] of Object.entries(params)) {
    if (valor) url.searchParams.set(chave, valor);
  }
  return new Request(url);
}

export async function executarFerramenta(
  nome: NomeFerramenta,
  p: ParametrosValidados,
  usuarioId: string,
  agora = new Date(),
): Promise<ResultadoFerramenta> {
  let resposta: Response;
  switch (nome) {
    case "consultar_os":
      resposta = consultarOsNumero(p.numero!, usuarioId, agora);
      break;
    case "listar_os_abertas":
      resposta = consultarOsAbertas(
        pedido("/api/bot/v1/os", { abertas: "1", setor: p.setor, tag: p.tag, tipo: p.tipo, limit: "15" }),
        usuarioId,
        agora,
      );
      break;
    case "consultar_equipamento":
      resposta = consultarEquipamento(p.tag!, usuarioId, agora);
      break;
    case "consultar_cronograma":
      resposta = consultarCronograma(pedido("/api/bot/v1/cronograma", { setor: p.setor, tag: p.tag }), usuarioId, agora);
      break;
    case "consultar_calibracao":
      resposta = consultarCalibracao(
        pedido("/api/bot/v1/calibracao", { setor: p.setor, ano: p.ano ? String(p.ano) : undefined }),
        usuarioId,
        agora,
      );
      break;
    case "consultar_historico_corretivas":
      resposta = consultarHistorico(
        pedido("/api/bot/v1/os/historico", { setor: p.setor, ano: p.ano ? String(p.ano) : undefined }),
        usuarioId,
      );
      break;
  }
  let dados: unknown = null;
  try {
    dados = await resposta.json();
  } catch {
    dados = null;
  }
  return { status: resposta.status, dados: limparDadosParaModelo(dados) };
}

export function dadosParaTexto(resultado: ResultadoFerramenta) {
  const texto = JSON.stringify({ status: resultado.status, dados: resultado.dados });
  if (texto.length <= LIMITE_DADOS) return texto;
  return JSON.stringify({ status: resultado.status, dados: "resultado grande demais; peça um recorte menor" });
}
