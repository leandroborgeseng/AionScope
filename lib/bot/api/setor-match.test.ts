import assert from "node:assert/strict";
import { test } from "node:test";
import { decidirSetor, resolverSetor, catalogarNomes } from "./setor-match";

const nomes = ["Centro Cirúrgico", "Centro Cirúrgico Ambulatorial", "Farmácia Satélite Centro Cirúrgico", "UTI ZZ"];

test("setor casa exato, por prefixo e por apelido, sem a Farmácia Satélite", () => {
  const catalogo = catalogarNomes(nomes);
  const apelidos = [{ apelido: "CC", nome: "Centro Cirúrgico" }];
  assert.equal(resolverSetor("centro   cirúrgico", catalogo, apelidos).tipo, "ok");
  assert.equal(resolverSetor("cc", catalogo, apelidos).tipo, "ok");
  const curto = resolverSetor("centro", catalogo, apelidos);
  assert.equal(curto.tipo, "ambiguo");
  if (curto.tipo === "ambiguo") {
    assert.deepEqual(
      curto.candidatos.map((item) => item.setor),
      ["CENTRO CIRÚRGICO", "CENTRO CIRÚRGICO AMBULATORIAL"],
    );
  }
  const ambulatorio = resolverSetor("Centro Cirúrgico Ambulatorial", catalogo, apelidos);
  assert.equal(ambulatorio.tipo, "ok");
  if (ambulatorio.tipo === "ok") assert.equal(ambulatorio.nome, "CENTRO CIRÚRGICO AMBULATORIAL");
  const farmacia = resolverSetor("Farmácia Satélite Centro Cirúrgico", catalogo, apelidos);
  assert.equal(farmacia.tipo, "ok");
});

test("CC casa 10A e 97 no formato do Effort, não a Farmácia 17B", () => {
  const catalogo = catalogarNomes([
    "CENTRO CIRÚRGICO - 10A",
    "CENTRO CIRÚRGICO AMBULATORIAL - 97",
    "FARMÁCIA SATÉLITE CENTRO CIRÚRGICO - 17B",
    "UTI ZZ",
  ]);
  const apelidos = [{ apelido: "CC", nome: "Centro Cirúrgico" }];
  for (const consulta of ["Centro Cirúrgico", "cc", "CC"]) {
    const resolvido = resolverSetor(consulta, catalogo, apelidos);
    assert.equal(resolvido.tipo, "ambiguo", consulta);
    if (resolvido.tipo === "ambiguo") {
      assert.deepEqual(
        resolvido.candidatos.map((item) => item.setor),
        ["CENTRO CIRÚRGICO - 10A", "CENTRO CIRÚRGICO AMBULATORIAL - 97"],
      );
    }
  }
  const exato = resolverSetor("CENTRO CIRÚRGICO - 10A", catalogo, apelidos);
  assert.equal(exato.tipo, "ok");
  if (exato.tipo === "ok") assert.equal(exato.nome, "CENTRO CIRÚRGICO - 10A");
  const soFarmacia = resolverSetor("FARMÁCIA SATÉLITE CENTRO CIRÚRGICO - 17B", catalogo, apelidos);
  assert.equal(soFarmacia.tipo, "ok");
  if (soFarmacia.tipo === "ok") assert.equal(soFarmacia.nome, "FARMÁCIA SATÉLITE CENTRO CIRÚRGICO - 17B");
  const codigo = resolverSetor("10A", catalogo, apelidos);
  assert.equal(codigo.tipo, "ok");
  if (codigo.tipo === "ok") assert.equal(codigo.nome, "CENTRO CIRÚRGICO - 10A");
});

test("CME casa a Central de Materiais pelo apelido e pelo código 19", () => {
  const catalogo = catalogarNomes([
    "CENTRAL DE MATERIAIS E ESTERILIZAÇÃO - 19",
    "CENTRO CIRÚRGICO - 10A",
    "TOMOGRAFIA SJH - 205",
  ]);
  const apelidos = [{ apelido: "CME", nome: "CENTRAL DE MATERIAIS E ESTERILIZAÇÃO" }];
  for (const consulta of ["CME", "cme", "CENTRAL DE MATERIAIS E ESTERILIZAÇÃO", "19"]) {
    const resolvido = resolverSetor(consulta, catalogo, apelidos);
    assert.equal(resolvido.tipo, "ok", consulta);
    if (resolvido.tipo === "ok") assert.equal(resolvido.nome, "CENTRAL DE MATERIAIS E ESTERILIZAÇÃO - 19");
  }
  assert.equal(resolverSetor("CME", catalogo, []).tipo, "nao_encontrado");
});

test("apelido com dois nomes devolve candidatos", () => {
  const catalogo = catalogarNomes(nomes);
  const resolvido = resolverSetor("zz", catalogo, [
    { apelido: "ZZ", nome: "Centro Cirúrgico" },
    { apelido: "ZZ", nome: "UTI ZZ" },
  ]);
  assert.equal(resolvido.tipo, "ambiguo");
  if (resolvido.tipo === "ambiguo") {
    assert.deepEqual(
      resolvido.candidatos.map((item) => item.setor),
      ["CENTRO CIRÚRGICO", "UTI ZZ"],
    );
  }
});

test("assistência ignora o parâmetro; gestão filtra qualquer setor", () => {
  const travado = decidirSetor({
    assistencial: true,
    gestao: false,
    vinculos: ["Centro Cirúrgico"],
    consulta: "UTI ZZ",
    nomesNaCopia: nomes,
    modo: "lista",
    apelidos: [],
  });
  assert.equal(travado.tipo, "chaves");
  if (travado.tipo === "chaves") assert.deepEqual([...travado.chaves], ["CENTRO CIRURGICO"]);

  const vazio = decidirSetor({
    assistencial: true,
    gestao: false,
    vinculos: [],
    consulta: "UTI ZZ",
    nomesNaCopia: nomes,
    modo: "lista",
    apelidos: [],
  });
  assert.equal(vazio.tipo, "nao_cadastrado");

  const gestao = decidirSetor({
    assistencial: false,
    gestao: true,
    vinculos: ["Centro Cirúrgico"],
    consulta: "UTI ZZ",
    nomesNaCopia: nomes,
    modo: "lista",
    apelidos: [],
  });
  assert.equal(gestao.tipo, "chaves");
  if (gestao.tipo === "chaves") assert.deepEqual([...gestao.chaves], ["UTI ZZ"]);
});
