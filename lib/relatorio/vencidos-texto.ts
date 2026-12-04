/**
 * Texto do WhatsApp. Acima de 4096 caracteres, a mensagem parte entre itens
 * e marca parte i/n. Cada continuação repete o cabeçalho do setor.
 * Uma linha maior que o limite é quebrada, sem cortar um par de surrogate.
 */
import { paredeSaoPaulo } from "@/lib/pbi/dates";
import type { ItemFora, ItemVencido, RelatorioVencidos } from "./vencidos-fonte";

export const LIMITE_WHATSAPP = 4096;
export const TEXTO_EM_DIA = "Nenhuma manutenção vencida. Está tudo em dia.";

type Peca = { texto: string; cabeca: boolean; grupo: string };

function linhaVencido(item: ItemVencido) {
  const atraso = item.dias === 1 ? "1 dia de atraso" : `${item.dias} dias de atraso`;
  return `• ${item.patrimonio}, ${item.equipamento}, ${item.tipo} — *${atraso}*`;
}

function linhaFora(item: ItemFora) {
  return `• ${item.patrimonio}, ${item.equipamento}, ${item.setor} — ${item.motivo}`;
}

function pecasDe(relatorio: RelatorioVencidos): Peca[] {
  const pecas: Peca[] = [];
  const grupos = new Map<string, ItemVencido[]>();
  const ordem: string[] = [];
  for (const item of relatorio.vencidos) {
    if (!grupos.has(item.setor)) {
      grupos.set(item.setor, []);
      ordem.push(item.setor);
    }
    grupos.get(item.setor)!.push(item);
  }
  ordem.forEach((setor, indice) => {
    if (indice > 0) pecas.push({ texto: "", cabeca: false, grupo: setor });
    const itens = grupos.get(setor)!;
    pecas.push({ texto: `▪️ *${setor} (${itens.length})*`, cabeca: true, grupo: setor });
    for (const item of itens) pecas.push({ texto: linhaVencido(item), cabeca: false, grupo: setor });
  });
  if (relatorio.fora.length) {
    if (pecas.length) pecas.push({ texto: "", cabeca: false, grupo: "FORA DO CRONOGRAMA" });
    pecas.push({ texto: `▪️ *FORA DO CRONOGRAMA (${relatorio.fora.length})*`, cabeca: true, grupo: "FORA DO CRONOGRAMA" });
    for (const item of relatorio.fora) pecas.push({ texto: linhaFora(item), cabeca: false, grupo: "FORA DO CRONOGRAMA" });
  }
  return pecas;
}

function dataSemana(relogio: Date) {
  const dd = String(relogio.getDate()).padStart(2, "0");
  const mm = String(relogio.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}`;
}

function cabecalho(ddmm: string, total: number, parte: number, n: number) {
  const linhas = ["Bom dia.", "", `🛠️ *MANUTENÇÕES VENCIDAS — SEMANA ${ddmm}*`];
  if (n > 1) linhas.push(`*Parte ${parte}/${n}*`);
  if (parte === 1) {
    linhas.push("", `*Total geral: ${total}*`);
    if (total === 0) linhas.push("", TEXTO_EM_DIA);
  }
  return linhas.join("\n");
}

function juntar(prefixo: string, linhas: string[]) {
  const corpo = linhas.filter((linha, indice) => linha !== "" || (indice > 0 && indice < linhas.length - 1));
  while (corpo[0] === "") corpo.shift();
  while (corpo[corpo.length - 1] === "") corpo.pop();
  if (!corpo.length) return prefixo;
  return `${prefixo}\n\n${corpo.join("\n")}`;
}

function continuacao(grupo: string) {
  return `▪️ *${grupo}* (cont.)`;
}

/** Corta em code units sem deixar um surrogate alto no fim do pedaço. */
function cortar(texto: string, fim: number) {
  let corte = Math.max(1, Math.min(fim, texto.length));
  if (corte < texto.length) {
    const codigo = texto.charCodeAt(corte - 1);
    if (codigo >= 0xd800 && codigo <= 0xdbff) corte -= 1;
  }
  if (corte < 1) corte = 1;
  return corte;
}

function render(fatias: Peca[], maxLinha: number): string[] {
  const linhas: string[] = [];
  let grupoAberto: string | null = null;
  const empurra = (texto: string) => {
    let i = 0;
    while (i < texto.length) {
      const corte = Math.min(texto.length, i + cortar(texto.slice(i), maxLinha));
      linhas.push(texto.slice(i, corte));
      i = corte;
    }
  };
  for (const fatia of fatias) {
    if (fatia.texto === "") {
      if (linhas.length && linhas[linhas.length - 1] !== "") linhas.push("");
      continue;
    }
    if (fatia.cabeca) {
      empurra(fatia.texto);
      grupoAberto = fatia.grupo;
      continue;
    }
    if (fatia.grupo !== grupoAberto) {
      empurra(continuacao(fatia.grupo));
      grupoAberto = fatia.grupo;
    }
    empurra(fatia.texto);
  }
  while (linhas[0] === "") linhas.shift();
  while (linhas.length && linhas[linhas.length - 1] === "") linhas.pop();
  return linhas;
}

export function montarPartes(relatorio: RelatorioVencidos, instante: Date, limite = LIMITE_WHATSAPP) {
  const relogio = paredeSaoPaulo(instante);
  const ddmm = dataSemana(relogio);
  const total = relatorio.vencidos.length;
  const pecas = pecasDe(relatorio);
  const unica = juntar(cabecalho(ddmm, total, 1, 1), pecas.map((peca) => peca.texto));
  if (unica.length <= limite) return [unica];

  const prefixo = cabecalho(ddmm, total, 99, 99);
  const orcamento = Math.max(1, limite - prefixo.length - 2);
  const blocos: Peca[][] = [];
  let atual: Peca[] = [];

  const cabe = (base: Peca[], extra: Peca) => render([...base, extra], orcamento).join("\n").length <= orcamento;

  const fechar = () => {
    if (atual.length) blocos.push(atual);
    atual = [];
  };

  const encaixar = (peca: Peca) => {
    if (peca.texto === "" && atual.length === 0) return;
    if (cabe(atual, peca)) {
      atual.push(peca);
      return;
    }
    if (atual.length) fechar();
    if (peca.texto === "") return;
    if (cabe(atual, peca)) {
      atual.push(peca);
      return;
    }
    let resto = peca.texto;
    let cabeca = peca.cabeca;
    while (resto.length) {
      let baixo = 1;
      let alto = resto.length;
      let melhor = 1;
      while (baixo <= alto) {
        const bruto = (baixo + alto) >> 1;
        const meio = cortar(resto, bruto);
        const tentativa: Peca = { texto: resto.slice(0, meio), cabeca, grupo: peca.grupo };
        if (cabe(atual, tentativa)) {
          melhor = meio;
          baixo = Math.max(meio, bruto) + 1;
        } else {
          alto = Math.min(meio, bruto) - 1;
        }
      }
      melhor = cortar(resto, melhor);
      const pedaco = resto.slice(0, melhor);
      resto = resto.slice(melhor);
      if (atual.length && !cabe(atual, { texto: pedaco, cabeca, grupo: peca.grupo })) fechar();
      atual.push({ texto: pedaco, cabeca, grupo: peca.grupo });
      cabeca = false;
      if (resto.length) fechar();
    }
  };

  for (let i = 0; i < pecas.length; i++) {
    const peca = pecas[i]!;
    if (!peca.cabeca) {
      encaixar(peca);
      continue;
    }
    const proxima = pecas[i + 1];
    const junto = proxima && proxima.texto !== "" && proxima.grupo === peca.grupo ? proxima : null;
    if (junto && atual.length && (!cabe(atual, peca) || !cabe([...atual, peca], junto))) fechar();
    encaixar(peca);
    if (junto) {
      encaixar(junto);
      i += 1;
    }
  }
  fechar();
  const n = Math.max(1, blocos.length);
  return blocos.map((fatias, indice) => juntar(cabecalho(ddmm, total, indice + 1, n), render(fatias, orcamento)));
}
