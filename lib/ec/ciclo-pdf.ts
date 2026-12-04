/**
 * PDF do Ciclo de vida.
 * pdfkit 0.17 com pdfVersion 1.7ext3 = AES-256 (extensão 3).
 * Sem senha de usuário (abre direto). Senha de proprietário aleatória, só nesta função:
 * não volta na resposta, não é gravada e não entra em log.
 * Permissões: impressão em alta; copiar, extrair, modificar e anotar ficam desligados.
 * Tabelas são texto (não imagem): a trava de cópia é a permissão do PDF.
 *
 * Fonte Outfit (OFL) em lib/ec/ciclo-pdf/fonts — a mesma família do site (--font-outfit).
 * Cores: CORES_CICLO, iguais a docs/design/sala/tokens.css.
 * Logotipo: public/aion-logo.png.
 */
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import { rotuloJanelaOs } from "@/lib/ec/ciclo-os";
import { contagemPt } from "@/lib/ec/texto";
import {
  CORES_CICLO,
  montarDocumentoCiclo,
  formatoMoedaCurto,
  pctParque,
  type GrupoSetorCiclo,
  textoContagemOs,
  textoOs3Anos,
  type DocumentoCiclo,
  type FiltroCiclo,
} from "@/lib/ec/ciclo-visao";
import type { SalaSnapshot } from "@/lib/ec/snapshot-tipos";

const MARGEM_X = 32;
const TOPO = 72;
const RODAPE = 48;

function senhaPadrao() {
  return randomBytes(32).toString("hex");
}

let gerarSenhaProprietario = senhaPadrao;

/** Só testes. Produção usa 32 bytes de crypto.randomBytes. */
export function __setGerarSenhaProprietarioParaTestes(fn: (() => string) | null) {
  gerarSenhaProprietario = fn ?? senhaPadrao;
}

function senhaProprietario() {
  const senha = gerarSenhaProprietario();
  if (Buffer.byteLength(senha, "utf8") < 32) {
    throw new Error("senha de proprietário insuficiente");
  }
  return senha;
}

function fonte(nome: string) {
  return path.join(process.cwd(), "lib/ec/ciclo-pdf/fonts", nome);
}

function logoArquivo() {
  return path.join(process.cwd(), "public", "aion-logo.png");
}

function paraBuffer(doc: PDFKit.PDFDocument) {
  return new Promise<Buffer>((resolve, reject) => {
    const partes: Buffer[] = [];
    doc.on("data", (parte: Buffer) => {
      partes.push(Buffer.isBuffer(parte) ? parte : Buffer.from(parte));
    });
    doc.on("end", () => resolve(Buffer.concat(partes)));
    doc.on("error", reject);
  });
}

function larguraUtil(doc: PDFKit.PDFDocument) {
  return doc.page.width - MARGEM_X * 2;
}

function garantir(doc: PDFKit.PDFDocument, altura: number) {
  if (doc.y + altura <= doc.page.height - RODAPE) return;
  doc.addPage();
  doc.x = MARGEM_X;
  doc.y = TOPO;
}

function textoLinha(doc: PDFKit.PDFDocument, valor: string, x: number, y: number, largura: number, opcoes?: { align?: "left" | "center" | "right" }) {
  doc.text(valor, x, y, {
    width: largura,
    height: 16,
    align: opcoes?.align,
    lineBreak: false,
    ellipsis: true,
  });
}

function desenharBarras(
  doc: PDFKit.PDFDocument,
  titulo: string,
  buckets: DocumentoCiclo["eol"],
  cor: string,
  valorParque: number,
  anoDestaque: string,
) {
  garantir(doc, 132);
  doc.font("Outfit-Bold").fontSize(12).fillColor(CORES_CICLO.azul);
  textoLinha(doc, titulo, MARGEM_X, doc.y, larguraUtil(doc));
  doc.y += 16;
  const y = doc.y;
  const altura = 100;
  const col = larguraUtil(doc) / Math.max(1, buckets.length);
  const maximo = Math.max(1, ...buckets.map((item) => item.quantidade));
  buckets.forEach((item, indice) => {
    const x = MARGEM_X + indice * col;
    const barra = item.quantidade ? Math.max(4, (item.quantidade / maximo) * 62) : 2;
    const base = y + 70;
    doc.save();
    doc.rect(x + 6, base - barra, Math.max(4, col - 12), barra).fill(item.ano === anoDestaque ? CORES_CICLO.azulEscuro : cor);
    doc.restore();
    doc.font("Outfit-Bold").fontSize(8).fillColor(CORES_CICLO.texto);
    textoLinha(doc, String(item.quantidade || "·"), x, y, col, { align: "center" });
    const pct = pctParque(item.investimento, valorParque);
    doc.font("Outfit").fontSize(7).fillColor(CORES_CICLO.texto2);
    textoLinha(doc, item.quantidade ? `${pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : "·", x, y + 10, col, { align: "center" });
    doc.font("Outfit-Semi").fontSize(8).fillColor(CORES_CICLO.texto);
    textoLinha(doc, item.ano, x, base + 6, col, { align: "center" });
  });
  doc.y = y + altura;
}

function desenharTabelaEquipamentos(doc: PDFKit.PDFDocument, grupos: GrupoSetorCiclo[], janelaOsMeses: number) {
  const rotuloOs = rotuloJanelaOs(janelaOsMeses);
  doc.addPage();
  doc.x = MARGEM_X;
  doc.y = TOPO;
  doc.font("Outfit-Bold").fontSize(14).fillColor(CORES_CICLO.azul);
  textoLinha(doc, "Equipamentos por setor", MARGEM_X, doc.y, larguraUtil(doc));
  doc.y += 18;
  doc.font("Outfit").fontSize(9).fillColor(CORES_CICLO.texto2);
  textoLinha(
    doc,
    `Agrupados por setor, com subtotais. OS dos últimos ${rotuloOs} (${janelaOsMeses > 24 ? "API + histórico guardado pelo AionScope" : "limite da API de OS"}) só nos substituíveis; "—" = sem contagem.`,
    MARGEM_X,
    doc.y,
    larguraUtil(doc),
  );
  doc.y += 16;

  const colunas = [36, 42, 268, 78, 70, 78, 150];
  const cabecalhos = ["Marco", "Ano", "Equipamento", "Tag", "Data", "Valor", `OS ${rotuloOs}`];
  const desenharCabeca = () => {
    garantir(doc, 28);
    const y = doc.y;
    doc.save();
    doc.rect(MARGEM_X, y, larguraUtil(doc), 16).fill(CORES_CICLO.fundo);
    doc.restore();
    doc.font("Outfit-Bold").fontSize(7).fillColor(CORES_CICLO.azul);
    let x = MARGEM_X;
    cabecalhos.forEach((rotulo, indice) => {
      textoLinha(doc, rotulo, x + 2, y + 4, (colunas[indice] ?? 40) - 4);
      x += colunas[indice] ?? 40;
    });
    doc.y = y + 18;
  };

  if (!grupos.length) {
    desenharCabeca();
    doc.font("Outfit").fontSize(10).fillColor(CORES_CICLO.texto2);
    textoLinha(doc, "Nenhum equipamento no recorte.", MARGEM_X, doc.y, larguraUtil(doc));
    return;
  }

  const novaPaginaSe = (altura: number, comCabeca: boolean) => {
    if (doc.y + altura > doc.page.height - RODAPE) {
      doc.addPage();
      doc.x = MARGEM_X;
      doc.y = TOPO;
      if (comCabeca) desenharCabeca();
    }
  };

  for (const grupo of grupos) {
    // Cabeçalho do setor nunca fica órfão no fim da página: exige espaço para ele e uma linha.
    novaPaginaSe(16 + 18 + 28, false);
    const yg = doc.y;
    doc.save();
    doc.rect(MARGEM_X, yg, larguraUtil(doc), 16).fill(CORES_CICLO.azul);
    doc.restore();
    doc.font("Outfit-Bold").fontSize(9).fillColor(CORES_CICLO.branco);
    textoLinha(doc, `${grupo.setor} · ${contagemPt(grupo.subtotal.equipamentos, "equipamento", "equipamentos")}`, MARGEM_X + 4, yg + 4, larguraUtil(doc) - 8);
    doc.y = yg + 18;
    desenharCabeca();

    for (const item of grupo.linhas) {
      novaPaginaSe(28, true);
      const y = doc.y;
      const osTotal = item.substituivel && item.os3Anos ? String(item.os3Anos.total) : "—";
      const valores = [item.origem, item.ano, item.equipamento, item.tag, item.data, item.valor, osTotal];
      doc.font("Outfit").fontSize(7).fillColor(CORES_CICLO.texto);
      let x = MARGEM_X;
      valores.forEach((valor, indice) => {
        textoLinha(doc, valor, x + 2, y, (colunas[indice] ?? 40) - 4);
        x += colunas[indice] ?? 40;
      });
      doc.y = y + 12;
      const frase = item.substituivel ? textoOs3Anos(item.os3Anos, janelaOsMeses) : null;
      if (frase) {
        doc.font("Outfit").fontSize(7).fillColor(CORES_CICLO.azul);
        textoLinha(doc, frase, MARGEM_X, doc.y, larguraUtil(doc));
        doc.y += 12;
      } else if (item.substituivel) {
        doc.font("Outfit").fontSize(7).fillColor(CORES_CICLO.alerta);
        textoLinha(doc, `OS ${rotuloOs}: histórico indisponível`, MARGEM_X, doc.y, larguraUtil(doc));
        doc.y += 12;
      }
    }

    novaPaginaSe(30, false);
    const sub = grupo.subtotal;
    const ys = doc.y + 2;
    doc.save();
    doc.rect(MARGEM_X, ys, larguraUtil(doc), 16).fill(CORES_CICLO.trilho);
    doc.restore();
    doc.font("Outfit-Bold").fontSize(8).fillColor(CORES_CICLO.texto);
    const os = sub.os;
    const osTexto = sub.substituiveis
      ? `OS ${rotuloOs} (${contagemPt(sub.substituiveis, "substituível", "substituíveis")}): ${textoContagemOs(os)}${sub.semHistorico ? ` · ${sub.semHistorico} sem histórico` : ""}`
      : "Sem substituíveis";
    textoLinha(
      doc,
      `Subtotal ${grupo.setor}: ${sub.equipamentos} equip. · ${formatoMoedaCurto(sub.valor)} · ${osTexto}`,
      MARGEM_X + 4,
      ys + 4,
      larguraUtil(doc) - 8,
    );
    doc.y = ys + 24;
  }
}

function carimbar(doc: PDFKit.PDFDocument, documento: DocumentoCiclo) {
  const faixa = doc.bufferedPageRange();
  const total = faixa.count;
  for (let indice = 0; indice < total; indice += 1) {
    doc.switchToPage(faixa.start + indice);
    const largura = doc.page.width;
    const altura = doc.page.height;
    doc.save();
    doc.fillOpacity(0.14);
    doc.fillColor(CORES_CICLO.azul);
    doc.font("Outfit-Semi").fontSize(16);
    doc.rotate(-28, { origin: [largura / 2, altura / 2] });
    textoLinha(doc, `${documento.usuario} · ${documento.geradoEm}`, largura / 2 - 250, altura / 2 - 8, 500, { align: "center" });
    if (documento.titular) {
      doc.font("Outfit").fontSize(12);
      textoLinha(doc, documento.titular, largura / 2 - 250, altura / 2 + 14, 500, { align: "center" });
    }
    doc.restore();

    doc.save();
    doc.rect(0, 0, largura * 0.45, 5).fill(CORES_CICLO.verde);
    doc.rect(largura * 0.45, 0, largura, 5).fill(CORES_CICLO.azul);
    const logo = logoArquivo();
    if (existsSync(logo)) {
      doc.image(logo, MARGEM_X, 14, { height: 26 });
    } else {
      doc.font("Outfit-Bold").fontSize(12).fillColor(CORES_CICLO.azul);
      textoLinha(doc, "AION", MARGEM_X, 18, 80);
    }
    doc.font("Outfit-Bold").fontSize(16).fillColor(CORES_CICLO.texto);
    textoLinha(doc, documento.titulo, 150, 12, 220);
    doc.font("Outfit").fontSize(8).fillColor(CORES_CICLO.texto2);
    textoLinha(doc, `Setor: ${documento.setorRotulo}`, 150, 32, 200);
    textoLinha(doc, `Ano: ${documento.anoRotulo}`, 360, 32, 140);
    textoLinha(doc, `Gerado em: ${documento.geradoEm}`, 510, 32, 280);

    const yRodape = altura - 32;
    doc.moveTo(MARGEM_X, yRodape).lineTo(largura - MARGEM_X, yRodape).lineWidth(0.6).strokeColor(CORES_CICLO.borda).stroke();
    doc.font("Outfit").fontSize(8).fillColor(CORES_CICLO.texto2);
    textoLinha(doc, "Aion · Ciclo de vida", MARGEM_X, yRodape + 8, 150);
    if (documento.titular) {
      textoLinha(doc, documento.titular, 180, yRodape + 8, largura - 340, { align: "center" });
    }
    textoLinha(doc, `Página ${indice + 1} de ${total}`, largura - 150, yRodape + 8, 118, { align: "right" });
    doc.restore();
  }
}

function desenharConsolidado(doc: PDFKit.PDFDocument, documento: DocumentoCiclo) {
  doc.font("Outfit-Bold").fontSize(11).fillColor(CORES_CICLO.texto2);
  textoLinha(doc, "Resumo do indicador", MARGEM_X, doc.y, larguraUtil(doc));
  doc.y += 16;
  const cartoes = [
    ["Valor do parque", documento.resumo.valorParque],
    ["Em ciclo", String(documento.resumo.emCiclo)],
    ["EOL no horizonte", String(documento.resumo.eolHorizonte)],
    ["EOS no horizonte", String(documento.resumo.eosHorizonte)],
    ["Fim de serviço", String(documento.resumo.fimDeServico)],
    ["Equipamentos no recorte", String(documento.resumo.equipamentos)],
  ];
  const y = doc.y;
  const col = larguraUtil(doc) / cartoes.length;
  cartoes.forEach((cartao, indice) => {
    const x = MARGEM_X + indice * col;
    doc.save();
    doc.roundedRect(x + 2, y, col - 6, 42, 6).fill(CORES_CICLO.fundo);
    doc.restore();
    doc.font("Outfit").fontSize(7).fillColor(CORES_CICLO.texto2);
    textoLinha(doc, cartao[0] ?? "", x + 6, y + 6, col - 14);
    doc.font("Outfit-Bold").fontSize(10).fillColor(CORES_CICLO.azul);
    textoLinha(doc, cartao[1] ?? "", x + 6, y + 20, col - 14);
  });
  doc.y = y + 54;

  const anoDestaque = documento.anoRotulo === "Todos" ? "" : documento.anoRotulo;
  desenharBarras(doc, "EOL · fim de vida · 10 anos", documento.eol, CORES_CICLO.azul, documento.valorParqueNumero, anoDestaque);
  doc.y += 8;
  desenharBarras(doc, "EOS · fim de serviço · 10 anos", documento.eos, CORES_CICLO.alerta, documento.valorParqueNumero, anoDestaque);
  doc.y += 8;

  garantir(doc, 36);
  doc.font("Outfit-Bold").fontSize(12).fillColor(CORES_CICLO.azul);
  textoLinha(doc, `Fim de serviço próximo · ${documento.resumo.fimDeServico}`, MARGEM_X, doc.y, larguraUtil(doc));
  doc.y += 16;
  if (!documento.fimDeVida.length) {
    doc.font("Outfit").fontSize(9).fillColor(CORES_CICLO.texto2);
    textoLinha(doc, "Nenhum equipamento com fim de serviço no horizonte ou vencido.", MARGEM_X, doc.y, larguraUtil(doc));
    doc.y += 14;
  }
  for (const item of documento.fimDeVida) {
    garantir(doc, 26);
    doc.font("Outfit-Semi").fontSize(9).fillColor(CORES_CICLO.texto);
    textoLinha(doc, `${item.equipamento} · ${item.tag}`, MARGEM_X, doc.y, 460);
    doc.font("Outfit").fontSize(8).fillColor(CORES_CICLO.texto2);
    textoLinha(doc, item.valorSubstituicao, MARGEM_X + 470, doc.y, 120, { align: "right" });
    doc.y += 12;
    const os = item.substituivel ? textoOs3Anos(item.os3Anos, documento.janelaOsMeses) : null;
    if (os) {
      doc.font("Outfit").fontSize(8).fillColor(CORES_CICLO.azul);
      textoLinha(doc, os, MARGEM_X, doc.y, larguraUtil(doc));
      doc.y += 12;
    }
  }

  doc.y += 6;
  garantir(doc, 28);
  doc.font("Outfit-Bold").fontSize(12).fillColor(CORES_CICLO.azul);
  textoLinha(doc, "Idade do parque", MARGEM_X, doc.y, larguraUtil(doc));
  doc.y += 16;
  const maximo = Math.max(1, ...documento.histograma.map((faixa) => faixa.emVida + faixa.alem));
  for (const faixa of documento.histograma) {
    garantir(doc, 16);
    const y = doc.y;
    const total = faixa.emVida + faixa.alem;
    doc.font("Outfit").fontSize(8).fillColor(CORES_CICLO.texto);
    textoLinha(doc, faixa.faixa, MARGEM_X, y, 90);
    const trilho = larguraUtil(doc) - 160;
    const em = (faixa.emVida / maximo) * trilho;
    const alem = (faixa.alem / maximo) * trilho;
    doc.save();
    doc.rect(MARGEM_X + 96, y + 1, trilho, 8).fill(CORES_CICLO.trilho);
    if (em) doc.rect(MARGEM_X + 96, y + 1, em, 8).fill(CORES_CICLO.azul);
    if (alem) doc.rect(MARGEM_X + 96 + em, y + 1, alem, 8).fill(CORES_CICLO.alerta);
    doc.restore();
    doc.font("Outfit-Bold").fontSize(8).fillColor(CORES_CICLO.texto);
    textoLinha(doc, String(total), MARGEM_X + 100 + trilho, y, 40, { align: "right" });
    doc.y = y + 14;
  }
}

export async function renderizarPdfCiclo(entrada: {
  snapshot: SalaSnapshot;
  filtro: FiltroCiclo;
  agora: Date;
  usuario: string;
  titular: string | null;
}) {
  const documento = montarDocumentoCiclo({
    ciclo: entrada.snapshot.ciclo,
    filtro: entrada.filtro,
    agora: entrada.agora,
    usuario: entrada.usuario,
    titular: entrada.titular,
  });
  const senha = senhaProprietario();
  const doc = new PDFDocument({
    pdfVersion: "1.7ext3",
    ownerPassword: senha,
    permissions: { printing: "highResolution" },
    bufferPages: true,
    size: "A4",
    layout: "landscape",
    margins: { top: TOPO, bottom: RODAPE, left: MARGEM_X, right: MARGEM_X },
    info: { Title: "Ciclo de vida", Author: "Aion" },
    lang: "pt-BR",
  });
  const pronto = paraBuffer(doc);
  doc.registerFont("Outfit", fonte("Outfit-Regular.ttf"));
  doc.registerFont("Outfit-Semi", fonte("Outfit-SemiBold.ttf"));
  doc.registerFont("Outfit-Bold", fonte("Outfit-Bold.ttf"));
  try {
    desenharConsolidado(doc, documento);
    desenharTabelaEquipamentos(doc, documento.grupos, documento.janelaOsMeses);
    carimbar(doc, documento);
    doc.end();
  } catch (erro) {
    doc.end();
    await pronto.catch(() => undefined);
    throw erro;
  }
  return pronto;
}

export function logoCicloExiste() {
  return existsSync(logoArquivo());
}
