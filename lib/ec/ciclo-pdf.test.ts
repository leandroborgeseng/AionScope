import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server";
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import { COOKIE_SESSAO_PAINEL, emitirSessaoPainel, GERACAO_PAINEL_ENV } from "@/lib/auth/painel-sessao";
import { closeDbForTests } from "@/lib/db/client";
import { __setGerarSenhaProprietarioParaTestes, logoCicloExiste, renderizarPdfCiclo } from "@/lib/ec/ciclo-pdf";
import {
  adotarAnoDoDrill,
  formatarGeracao,
  linhaTitularPdf,
  montarDocumentoCiclo,
  type FiltroCiclo,
} from "@/lib/ec/ciclo-visao";
import { snapshotDemoAgora } from "@/lib/ec/snapshot-demo-agora";
import type { ContagemOs3Anos } from "@/lib/ec/ciclo-os";
import type { SalaSnapshot } from "@/lib/ec/snapshot-tipos";
import { GET, __setFonteCicloPdfParaTestes } from "../../app/api/sala/ciclo-de-vida/pdf/route";

const require = createRequire(import.meta.url);
GlobalWorkerOptions.workerSrc = pathToFileURL(require.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs")).href;

const USUARIO = "ZZTESTE";
const TITULAR = "ZZTESTE Titular — 000.000.000-00";
const AGORA = new Date("2026-06-15T13:00:00.000Z");
const SENHA_A = "ZZTESTE-SENHA-PROPRIETARIO-001-NAO-LOGAR";
const SENHA_B = "ZZTESTE-SENHA-PROPRIETARIO-002-NAO-LOGAR";

const os9: ContagemOs3Anos = { total: 9, corretivas: 9, preventivas: 0, calibracoes: 0, segurancaEletrica: 0 };

function item(parcial: {
  tag: string;
  equipamento: string;
  setor: string;
  substituivel: boolean;
  os3Anos?: ContagemOs3Anos | null;
}) {
  return {
    tag: parcial.tag,
    equipamento: parcial.equipamento,
    setor: parcial.setor,
    data: "15/06/2027",
    valorSubstituicao: parcial.substituivel ? "R$ 1.000" : "—",
    substituivel: parcial.substituivel,
    os3Anos: parcial.substituivel ? (parcial.os3Anos ?? os9) : null,
  };
}

function snapshotZz(): { snap: SalaSnapshot; anoA: string; anoB: string } {
  const snap = snapshotDemoAgora();
  const anoA = snap.ciclo.previsaoEol[0]?.ano ?? "2027";
  const anoB = snap.ciclo.previsaoEol[1]?.ano ?? "2028";
  snap.ciclo.previsaoEol = snap.ciclo.previsaoEol.map((bucket) => ({
    ...bucket,
    quantidade: 0,
    investimento: 0,
    itens: [],
  }));
  snap.ciclo.previsaoEos = snap.ciclo.previsaoEos.map((bucket) => ({
    ...bucket,
    quantidade: 0,
    investimento: 0,
    itens: [],
  }));
  const eolA = snap.ciclo.previsaoEol.find((bucket) => bucket.ano === anoA);
  const eolB = snap.ciclo.previsaoEol.find((bucket) => bucket.ano === anoB);
  const eosA = snap.ciclo.previsaoEos.find((bucket) => bucket.ano === anoA);
  assert.ok(eolA && eolB && eosA);
  eolA.itens = [
    item({ tag: "ZZ-1", equipamento: "EQUIPAMENTO ZZTESTE 1", setor: "UTI", substituivel: true }),
    item({ tag: "ZZ-0", equipamento: "BOMBA ZZTESTE", setor: "UTI", substituivel: false, os3Anos: null }),
  ];
  eolA.quantidade = eolA.itens.length;
  eolB.itens = [item({ tag: "ZZ-2", equipamento: "AUTOCLAVE ZZTESTE", setor: "CME", substituivel: true, os3Anos: { ...os9, total: 1, corretivas: 1 } })];
  eolB.quantidade = 1;
  eosA.itens = [item({ tag: "ZZ-3", equipamento: "BOMBA EOS ZZTESTE", setor: "CME", substituivel: true })];
  eosA.quantidade = 1;
  snap.ciclo.fimDeVida = [
    {
      tag: "ZZ-F",
      equipamento: "FIM ZZTESTE",
      pontos: 1,
      criterios: "EOS",
      valorSubstituicao: "R$ 100",
      setor: "UTI",
      substituivel: false,
      os3Anos: null,
    },
  ];
  snap.ciclo.quantidadeFimDeVida = 1;
  return { snap, anoA, anoB };
}

function filtro(setor = "", ano = ""): FiltroCiclo {
  return { setor, ano };
}

async function abrir(pdf: Buffer) {
  const doc = await getDocument({ data: new Uint8Array(pdf), password: "", verbosity: 0 }).promise;
  return doc;
}

function norm(valor: string) {
  return valor.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

async function paginas(doc: PDFDocumentProxy) {
  const saida = [];
  for (let numero = 1; numero <= doc.numPages; numero += 1) {
    const pagina = await doc.getPage(numero);
    const conteudo = await pagina.getTextContent();
    const itens = conteudo.items.flatMap((item) => {
      if (!("str" in item)) return [];
      const giro = Math.abs(item.transform[1] ?? 0) > 0.1 || Math.abs(item.transform[2] ?? 0) > 0.1;
      return [{ str: item.str, y: item.transform[5] ?? 0, giro }];
    });
    saida.push({
      texto: norm(itens.map((item) => item.str).join(" ")),
      marca: norm(itens.filter((item) => item.giro).map((item) => item.str).join(" ")),
      rodape: norm(itens.filter((item) => !item.giro && item.y < 80).map((item) => item.str).join(" ")),
    });
  }
  return saida;
}

let dir = "";
const envAntes = { ...process.env };
const consoleAntes = { log: console.log, error: console.error, warn: console.warn, info: console.info };

before(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "ciclo-pdf-"));
  process.env.DATABASE_PATH = path.join(dir, "t.sqlite");
  closeDbForTests();
});

after(() => {
  __setGerarSenhaProprietarioParaTestes(null);
  __setFonteCicloPdfParaTestes(null);
  console.log = consoleAntes.log;
  console.error = consoleAntes.error;
  console.warn = consoleAntes.warn;
  console.info = consoleAntes.info;
  closeDbForTests();
  process.env = envAntes;
  rmSync(dir, { recursive: true, force: true });
});

test("o documento herda setor e ano e o drill preenche o ano", () => {
  const { snap, anoA, anoB } = snapshotZz();
  const uti = montarDocumentoCiclo({ ciclo: snap.ciclo, filtro: filtro("UTI", ""), agora: AGORA, usuario: USUARIO, titular: null });
  assert.equal(uti.setorRotulo, "UTI");
  assert.ok(uti.equipamentos.some((item) => item.equipamento === "EQUIPAMENTO ZZTESTE 1"));
  assert.equal(uti.equipamentos.some((item) => item.equipamento === "AUTOCLAVE ZZTESTE"), false);
  const ano = montarDocumentoCiclo({ ciclo: snap.ciclo, filtro: filtro("", anoB), agora: AGORA, usuario: USUARIO, titular: null });
  assert.equal(ano.anoRotulo, anoB);
  assert.deepEqual(
    ano.equipamentos.map((item) => item.equipamento),
    ["AUTOCLAVE ZZTESTE"],
  );
  assert.equal(ano.eol.some((bucket) => bucket.ano === anoA && bucket.quantidade > 0), true);
  const adotado = adotarAnoDoDrill(filtro("UTI", ""), `ciclo.eol.${anoB}`);
  assert.equal(adotado.ano, anoB);
  assert.equal(adotado.setor, "UTI");
});

test("PDF traz título, filtros, data, linhas e fica cifrado só com impressão", async () => {
  assert.equal(logoCicloExiste(), true);
  const { snap, anoA } = snapshotZz();
  const geradoEm = formatarGeracao(AGORA);
  const pdf = await renderizarPdfCiclo({
    snapshot: snap,
    filtro: filtro("UTI", anoA),
    agora: AGORA,
    usuario: USUARIO,
    titular: TITULAR,
  });
  assert.equal(pdf.subarray(0, 5).toString("latin1"), "%PDF-");
  assert.match(pdf.toString("latin1"), /\/Encrypt/);
  const doc = await abrir(pdf);
  const perms = await doc.getPermissions();
  assert.deepEqual([...(perms ?? [])].sort((a, b) => a - b), [4, 2048]);
  const folhas = await paginas(doc);
  assert.ok(folhas.length >= 2);
  const tudo = folhas.map((folha) => folha.texto).join(" ");
  assert.match(tudo, /Ciclo de vida/);
  assert.match(tudo, /Setor: UTI/);
  assert.match(tudo, new RegExp(`Ano: ${anoA}`));
  assert.ok(tudo.includes(norm(geradoEm)));
  assert.match(tudo, /EQUIPAMENTO ZZTESTE 1/);
  assert.match(tudo, /OS 24 meses: 9 · 9 corretivas/);
  assert.doesNotMatch(tudo, /AUTOCLAVE ZZTESTE/);
  folhas.forEach((folha, indice) => {
    assert.match(folha.rodape, new RegExp(`Página ${indice + 1} de ${folhas.length}`));
    assert.match(folha.marca, new RegExp(`${USUARIO} ·`));
    assert.ok(folha.marca.includes(norm(geradoEm).slice(0, 10)));
    assert.ok(folha.marca.includes("000.000.000-00"));
    assert.ok(folha.rodape.includes("000.000.000-00"));
  });
});

test("duas gerações têm senha de proprietário diferente e ela não aparece", async () => {
  const usadas: string[] = [];
  __setGerarSenhaProprietarioParaTestes(() => {
    const senha = usadas.length === 0 ? SENHA_A : SENHA_B;
    usadas.push(senha);
    return senha;
  });
  const registros: string[] = [];
  const gravar = (...args: unknown[]) => {
    registros.push(args.map((item) => String(item)).join(" "));
  };
  console.log = gravar;
  console.error = gravar;
  console.warn = gravar;
  console.info = gravar;
  const { snap } = snapshotZz();
  const entrada = { snapshot: snap, filtro: filtro(), agora: AGORA, usuario: USUARIO, titular: null as string | null };
  const um = await renderizarPdfCiclo(entrada);
  const dois = await renderizarPdfCiclo(entrada);
  assert.deepEqual(usadas, [SENHA_A, SENHA_B]);
  assert.notEqual(um.toString("latin1"), dois.toString("latin1"));
  const junto = `${um.toString("latin1")}\n${dois.toString("latin1")}\n${registros.join("\n")}`;
  assert.equal(junto.includes(SENHA_A), false);
  assert.equal(junto.includes(SENHA_B), false);
});

test("PDF_TITULAR ausente ou em branco não entra no arquivo e não quebra", async () => {
  assert.equal(linhaTitularPdf(undefined), null);
  assert.equal(linhaTitularPdf(""), null);
  assert.equal(linhaTitularPdf("   "), null);
  assert.equal(linhaTitularPdf(`  ${TITULAR}  `), TITULAR);
  const { snap } = snapshotZz();
  const pdf = await renderizarPdfCiclo({
    snapshot: snap,
    filtro: filtro(),
    agora: AGORA,
    usuario: USUARIO,
    titular: linhaTitularPdf("   "),
  });
  const doc = await abrir(pdf);
  const folhas = await paginas(doc);
  const tudo = folhas.map((folha) => folha.texto).join(" ");
  assert.equal(tudo.includes("000.000.000-00"), false);
  assert.equal(tudo.includes("Titular"), false);
  folhas.forEach((folha) => {
    assert.match(folha.marca, new RegExp(`${USUARIO} ·`));
  });
});

test("a rota exige sessão e devolve application/pdf sem registrar o titular", async () => {
  const { snap, anoA } = snapshotZz();
  let chamadas = 0;
  __setFonteCicloPdfParaTestes(async () => {
    chamadas += 1;
    return snap;
  });
  const semSessao = await GET(new NextRequest("http://local/api/sala/ciclo-de-vida/pdf"));
  assert.equal(semSessao.status, 401);
  assert.equal(chamadas, 0);

  process.env.AIONSCOPE_PAINEL_USUARIO = USUARIO;
  process.env.AIONSCOPE_PAINEL_SENHA = "senha-zzteste-ficticia";
  process.env.SESSION_SECRET = "z".repeat(40);
  process.env.PDF_TITULAR = TITULAR;
  delete process.env[GERACAO_PAINEL_ENV];
  const registros: string[] = [];
  const gravar = (...args: unknown[]) => {
    registros.push(args.map((item) => String(item)).join(" "));
  };
  console.log = gravar;
  console.error = gravar;
  console.warn = gravar;
  console.info = gravar;
  const token = await emitirSessaoPainel();
  assert.ok(token);
  const resposta = await GET(
    new NextRequest(`http://local/api/sala/ciclo-de-vida/pdf?setor=UTI&ano=${anoA}`, {
      headers: { cookie: `${COOKIE_SESSAO_PAINEL}=${token}` },
    }),
  );
  assert.equal(resposta.status, 200);
  assert.equal(resposta.headers.get("content-type"), "application/pdf");
  assert.match(resposta.headers.get("content-disposition") ?? "", /ciclo-de-vida\.pdf/);
  const bytes = Buffer.from(await resposta.arrayBuffer());
  const doc = await abrir(bytes);
  const tudo = (await paginas(doc)).map((folha) => folha.texto).join(" ");
  assert.match(tudo, /Setor: UTI/);
  assert.match(tudo, new RegExp(`Ano: ${anoA}`));
  assert.ok(tudo.includes("000.000.000-00"));
  assert.equal(registros.join("\n").includes("000.000.000-00"), false);
  assert.equal(chamadas, 1);
});

test("equipamentos saem agrupados por setor com subtotais e contagem de OS > 0", async () => {
  const { snap } = snapshotZz();
  const pdf = await renderizarPdfCiclo({ snapshot: snap, filtro: filtro(), agora: AGORA, usuario: USUARIO, titular: null });
  const documento = montarDocumentoCiclo({ ciclo: snap.ciclo, filtro: filtro(), agora: AGORA, usuario: USUARIO, titular: null });
  assert.deepEqual(documento.grupos.map((g) => g.setor), ["CME", "UTI"]);
  const cme = documento.grupos[0];
  const uti = documento.grupos[1];
  assert.ok(cme && uti);
  assert.equal(cme.subtotal.equipamentos, 2);
  assert.equal(cme.subtotal.os.total, 10); // 1 (ZZ-2) + 9 (ZZ-3)
  assert.equal(uti.subtotal.equipamentos, 2);
  assert.equal(uti.subtotal.substituiveis, 1);
  assert.equal(uti.subtotal.os.total, 9);
  const tudo = (await paginas(await abrir(pdf))).map((f) => f.texto).join(" ");
  assert.match(tudo, /Equipamentos por setor/);
  assert.ok(tudo.indexOf("CME · 2 equipamentos") < tudo.indexOf("UTI · 2 equipamentos"));
  assert.ok(tudo.indexOf("AUTOCLAVE ZZTESTE") < tudo.indexOf("UTI · 2 equipamentos"));
  assert.ok(tudo.indexOf("EQUIPAMENTO ZZTESTE 1") > tudo.indexOf("UTI · 2 equipamentos"));
  assert.match(tudo, /Subtotal CME: 2 equip\..*OS 24 meses \(2 substituíveis\): 10/);
  assert.match(tudo, /Subtotal UTI: 2 equip\..*OS 24 meses \(1 substituível\): 9/);
});

test("sem histórico de OS o PDF não inventa zero", async () => {
  const { snap } = snapshotZz();
  for (const bucket of snap.ciclo.previsaoEol) for (const it of bucket.itens) if (it.substituivel) it.os3Anos = null;
  for (const bucket of snap.ciclo.previsaoEos) for (const it of bucket.itens) if (it.substituivel) it.os3Anos = null;
  const documento = montarDocumentoCiclo({ ciclo: snap.ciclo, filtro: filtro(), agora: AGORA, usuario: USUARIO, titular: null });
  assert.ok(documento.grupos.every((g) => g.subtotal.os.total === 0 && g.subtotal.semHistorico === g.subtotal.substituiveis));
  const pdf = await renderizarPdfCiclo({ snapshot: snap, filtro: filtro(), agora: AGORA, usuario: USUARIO, titular: null });
  const tudo = (await paginas(await abrir(pdf))).map((f) => f.texto).join(" ");
  assert.match(tudo, /histórico indisponível/);
  assert.match(tudo, /sem histórico/);
});

test("concordância no PDF: 1 equipamento, 1 substituível, 1 corretiva; janela de 36 meses no rótulo", async () => {
  const { snap } = snapshotZz();
  for (const bucket of snap.ciclo.previsaoEos) {
    bucket.itens = [];
    bucket.quantidade = 0;
  }
  snap.ciclo.janelaOsMeses = 36;
  const pdf = await renderizarPdfCiclo({ snapshot: snap, filtro: filtro(), agora: AGORA, usuario: USUARIO, titular: null });
  const tudo = (await paginas(await abrir(pdf))).map((f) => f.texto).join(" ");
  assert.match(tudo, /CME · 1 equipamento(?!s)/);
  assert.match(tudo, /UTI · 2 equipamentos/);
  assert.match(tudo, /Subtotal CME: 1 equip\..*OS 36 meses \(1 substituível\): 1 · 1 corretiva(?!s)/);
  assert.match(tudo, /Subtotal UTI: 2 equip\..*OS 36 meses \(1 substituível\)/);
  assert.doesNotMatch(tudo, /1 substituíveis|1 corretivas|1 equipamento\(s\)|equipamento\(s\)/);
});
