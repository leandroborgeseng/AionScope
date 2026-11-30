/**
 * Texto do WhatsApp. Cada item é uma linha inteira.
 * Acima de 4096 caracteres, a mensagem parte entre itens e marca parte i/n.
 */
import { paredeSaoPaulo } from "@/lib/pbi/dates";
import type { ItemFora, ItemVencido, RelatorioVencidos } from "./vencidos-fonte";

export const LIMITE_WHATSAPP = 4096;
const RESERVA_PARTE = 180;
export const TEXTO_EM_DIA = "Nenhuma manutenção vencida. Está tudo em dia.";

type Peca = { texto: string; cabeca: boolean };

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
    if (indice > 0) pecas.push({ texto: "", cabeca: false });
    const itens = grupos.get(setor)!;
    pecas.push({ texto: `▪️ *${setor} (${itens.length})*`, cabeca: true });
    for (const item of itens) pecas.push({ texto: linhaVencido(item), cabeca: false });
  });
  if (relatorio.fora.length) {
    if (pecas.length) pecas.push({ texto: "", cabeca: false });
    pecas.push({ texto: `▪️ *FORA DO CRONOGRAMA (${relatorio.fora.length})*`, cabeca: true });
    for (const item of relatorio.fora) pecas.push({ texto: linhaFora(item), cabeca: false });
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

function tamanho(linhas: string[]) {
  return linhas.join("\n").length;
}

export function montarPartes(relatorio: RelatorioVencidos, instante: Date, limite = LIMITE_WHATSAPP) {
  const relogio = paredeSaoPaulo(instante);
  const ddmm = dataSemana(relogio);
  const total = relatorio.vencidos.length;
  const pecas = pecasDe(relatorio);
  const unica = juntar(cabecalho(ddmm, total, 1, 1), pecas.map((peca) => peca.texto));
  if (unica.length <= limite) return [unica];

  const teto = Math.max(1, limite - RESERVA_PARTE);
  const blocos: string[][] = [];
  let atual: string[] = [];
  for (let i = 0; i < pecas.length; i++) {
    const peca = pecas[i]!;
    if (peca.texto === "" && atual.length === 0) continue;
    if (peca.cabeca) {
      const proxima = pecas[i + 1];
      const bloco = [peca.texto];
      if (proxima && proxima.texto !== "") bloco.push(proxima.texto);
      if (atual.length > 0 && tamanho([...atual, ...bloco]) > teto) {
        blocos.push(atual);
        atual = [];
      }
      atual.push(...bloco);
      if (bloco.length === 2) i += 1;
      continue;
    }
    if (atual.length > 0 && tamanho([...atual, peca.texto]) > teto) {
      blocos.push(atual);
      atual = peca.texto === "" ? [] : [peca.texto];
      continue;
    }
    atual.push(peca.texto);
  }
  if (atual.length) blocos.push(atual);
  const n = Math.max(1, blocos.length);
  return blocos.map((linhas, indice) => juntar(cabecalho(ddmm, total, indice + 1, n), linhas));
}
