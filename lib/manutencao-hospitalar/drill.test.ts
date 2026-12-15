import assert from "node:assert/strict";
import test from "node:test";
import { format, subDays } from "date-fns";
import type { CronogramaItem } from "@/lib/pbi/types";
import { montarPainelManutencaoHospitalar, type OsMhFonte } from "./agregar";
import {
  aplicarListaDrill,
  chaveCalor,
  chaveFaixa,
  chavePreventiva,
  chaveSemana,
  chaveTecnico,
  chaveTempo,
  filtrarDrillMh,
  montarLinhasDrill,
} from "./drill";
import { montarIndicadoresManutencaoHospitalar } from "./indicadores";

const agora = new Date(2026, 11, 15, 15, 0, 0);

function abertura(dias: number) {
  return format(subDays(agora, dias), "dd/MM/yyyy HH:mm");
}

function os(parcial: Partial<OsMhFonte> & Pick<OsMhFonte, "OS">): OsMhFonte {
  return {
    Oficina: "REFRIGERAÇÃO",
    Setor: "UTI",
    Prioridade: "NORMAL",
    TecnicoResolvedor: "Ana",
    Abertura: abertura(2),
    SituacaoDaOS: "Aberta",
    ...parcial,
  };
}

test("drill das abertas e do atraso acompanha o painel", () => {
  const itens = [
    os({ OS: "1", Prioridade: "ALTA (MÁX. 2HS)", Abertura: abertura(10), TecnicoResolvedor: "Ana" }),
    os({ OS: "2", Prioridade: "NORMAL", Abertura: abertura(3), TecnicoResolvedor: "Bruno" }),
    os({ OS: "3", Prioridade: "BAIXA (MÁX. 72HS)", Abertura: abertura(40) }),
    os({ OS: "4", SituacaoDaOS: "Fechada", Fechamento: abertura(1), Abertura: abertura(8) }),
    os({ OS: "5", Oficina: "ENGENHARIA CLÍNICA", Prioridade: "ALTA (MÁX. 2HS)", Abertura: abertura(20) }),
    os({ OS: "6", SituacaoDaOS: "Cancelada", Abertura: abertura(30) }),
    os({ OS: "7", Oficina: "TAPEÇARIA", Setor: "RECEPÇÃO", Prioridade: "ALTA (MÁX. 2HS)", Abertura: abertura(5) }),
  ];
  const painel = montarPainelManutencaoHospitalar(itens, agora, null);
  const linhas = montarLinhasDrill(itens, null, agora, null);
  assert.equal(filtrarDrillMh(linhas, "abertas").length, painel.kpis.abertas);
  assert.equal(filtrarDrillMh(linhas, "atrasadas").length, painel.kpis.atrasadas);
  assert.equal(filtrarDrillMh(linhas, "alta-todas").length, painel.kpis.altaAtrasadas);
  assert.equal(filtrarDrillMh(linhas, "com-data").length, painel.kpis.abertas);
  assert.deepEqual(filtrarDrillMh(linhas, "mais-antiga").map((linha) => linha.os), [painel.kpis.maisAntiga?.os]);
  assert.equal(filtrarDrillMh(linhas, chaveTecnico("Ana")).every((linha) => linha.tecnico === "Ana"), true);
  assert.equal(filtrarDrillMh(linhas, chaveFaixa("8-15", "alta")).some((linha) => linha.os === "1"), true);
  assert.equal(filtrarDrillMh(linhas, "abertas").some((linha) => linha.os === "5" || linha.os === "6" || linha.os === "4"), false);

  const tapeçaria = montarLinhasDrill(itens, null, agora, "tapecaria");
  assert.deepEqual(filtrarDrillMh(tapeçaria, "abertas").map((linha) => linha.os), ["7"]);
  assert.equal(filtrarDrillMh(tapeçaria, "abertas").length, montarPainelManutencaoHospitalar(itens, agora, "tapecaria").kpis.abertas);
});

test("busca, ordem e blocos dos indicadores", () => {
  const itens = [
    os({ OS: "1", Setor: "UTI", Abertura: "14/12/2026 08:00", DataDoAtendimento: "15/12/2026 08:00" }),
    os({ OS: "2", Setor: "UTI", Abertura: "13/12/2026 08:00", DataDoAtendimento: "13/12/2026 20:00" }),
    os({ OS: "3", Setor: "UTI", Abertura: "01/12/2026 08:00", Fechamento: "08/12/2026 08:00", SituacaoDaOS: "Fechada" }),
    os({ OS: "4", Setor: "CME", Abertura: abertura(4), PendenciaAberta: "AGUARDANDO MATERIAL", Ocorrencia: "Falta compressor" }),
    os({ OS: "8", Oficina: "TAPEÇARIA", Setor: "RECEPÇÃO", Abertura: abertura(1) }),
    os({
      OS: "9",
      Setor: "NUTRIÇÃO",
      Equipamento: "CÂMARA FRIA",
      TipoDeManutencao: "M - PREVENTIVA",
      Abertura: abertura(2),
    }),
  ];
  const cronograma: CronogramaItem[] = [
    {
      Empresa: "HSJ",
      CentroDeCusto: "HSJ",
      Setor: "NUTRIÇÃO",
      Equipamento: "CÂMARA FRIA",
      Fabricante: "",
      Modelo: "",
      Tag: "",
      PlanoDeManutencao: "PREVENTIVA REFRIGERAÇÃO",
      TipoDeManutencao: "M - PREVENTIVA",
      DataDaUltima: "",
      ProximaRealizacao: "01/12/2026",
      Perioridicade: "6",
      Observacao: "",
    },
  ];
  const indicadores = montarIndicadoresManutencaoHospitalar(itens, cronograma, agora, null);
  const linhas = montarLinhasDrill(itens, cronograma, agora, null);
  assert.equal(filtrarDrillMh(linhas, chaveTempo("REFRIGERAÇÃO", "atendimento")).length, 2);
  assert.deepEqual(
    filtrarDrillMh(linhas, "materiais").map((linha) => linha.os),
    indicadores.materiais.map((item) => item.os),
  );
  const calor = indicadores.calor;
  const setor = calor.setores[0];
  const oficina = calor.oficinas[0];
  if (setor && oficina) {
    const celula = filtrarDrillMh(linhas, chaveCalor(setor, oficina));
    const linha = calor.setores.indexOf(setor);
    const coluna = calor.oficinas.indexOf(oficina);
    assert.equal(celula.length, calor.valores[linha]?.[coluna]);
  }
  const semana = indicadores.semanas.find((item) => item.entradas > 0);
  assert.ok(semana);
  assert.equal(filtrarDrillMh(linhas, chaveSemana(semana.inicio, "entradas")).length, semana.entradas);
  assert.deepEqual(filtrarDrillMh(linhas, chavePreventiva("CÂMARA FRIA", "NUTRIÇÃO")).map((linha) => linha.os), ["9"]);

  const comFiltro = montarLinhasDrill(itens, cronograma, agora, "tapecaria");
  assert.equal(filtrarDrillMh(comFiltro, chaveTempo("REFRIGERAÇÃO")).length, 0);
  assert.deepEqual(filtrarDrillMh(comFiltro, chavePreventiva("CÂMARA FRIA", "NUTRIÇÃO")).map((linha) => linha.os), ["9"]);

  const busca = aplicarListaDrill(filtrarDrillMh(linhas, "abertas"), "compressor", { coluna: "os", direcao: "asc" });
  assert.deepEqual(busca.map((linha) => linha.os), ["4"]);
  const ordem = aplicarListaDrill(filtrarDrillMh(linhas, "abertas"), "", { coluna: "os", direcao: "desc" });
  assert.deepEqual(ordem.map((linha) => linha.os), ["9", "8", "4", "2", "1"]);
});

test("drill do tempo e do mapa segue o período; abertas e backlog não", () => {
  const itens = [
    os({ OS: "1", Abertura: "01/12/2026 08:00", DataDoAtendimento: "01/12/2026 12:00", Fechamento: "03/12/2026 08:00", SituacaoDaOS: "Fechada" }),
    os({ OS: "2", Abertura: "01/03/2025 08:00", DataDoAtendimento: "02/03/2025 08:00", Fechamento: "10/03/2025 08:00", SituacaoDaOS: "Fechada", Setor: "CME" }),
    os({ OS: "3", Abertura: "01/01/2024 08:00", SituacaoDaOS: "Aberta", Prioridade: "ALTA (MÁX. 2HS)" }),
    os({ OS: "4", Abertura: abertura(4), PendenciaAberta: "AGUARDANDO MATERIAL" }),
  ];
  const curto = montarLinhasDrill(itens, null, agora, null, 3);
  const longo = montarLinhasDrill(itens, null, agora, null, 24);
  const indicadoresCurto = montarIndicadoresManutencaoHospitalar(itens, null, agora, null, 3);
  const indicadoresLongo = montarIndicadoresManutencaoHospitalar(itens, null, agora, null, 24);

  assert.deepEqual(filtrarDrillMh(curto, chaveTempo("REFRIGERAÇÃO", "conclusao")).map((linha) => linha.os), ["1"]);
  assert.deepEqual(filtrarDrillMh(longo, chaveTempo("REFRIGERAÇÃO", "conclusao")).map((linha) => linha.os), ["2", "1"]);
  assert.equal(filtrarDrillMh(curto, chaveCalor("UTI", "REFRIGERAÇÃO")).length, indicadoresCurto.calor.valores[indicadoresCurto.calor.setores.indexOf("UTI")]?.[indicadoresCurto.calor.oficinas.indexOf("REFRIGERAÇÃO")]);
  assert.equal(filtrarDrillMh(longo, chaveCalor("CME", "REFRIGERAÇÃO")).some((linha) => linha.os === "2"), true);
  assert.equal(filtrarDrillMh(curto, chaveCalor("CME", "REFRIGERAÇÃO")).length, 0);
  assert.deepEqual(filtrarDrillMh(curto, "abertas").map((linha) => linha.os), ["3", "4"]);
  assert.deepEqual(filtrarDrillMh(longo, "abertas").map((linha) => linha.os), ["3", "4"]);
  assert.deepEqual(
    filtrarDrillMh(curto, "materiais").map((linha) => linha.os),
    indicadoresLongo.materiais.map((item) => item.os),
  );
  const semana = indicadoresCurto.semanas.find((item) => item.entradas > 0);
  assert.ok(semana);
  assert.equal(filtrarDrillMh(curto, chaveSemana(semana.inicio, "entradas")).length, semana.entradas);
  assert.equal(filtrarDrillMh(longo, chaveSemana(semana.inicio, "entradas")).length, semana.entradas);
});
