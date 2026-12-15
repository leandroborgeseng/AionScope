import { addDays, format, subDays } from "date-fns";
import type { CronogramaItem } from "@/lib/pbi/types";
import type { OsMhFonte } from "./agregar";

type Modelo = {
  oficina: string;
  setor: string;
  prioridade: string;
  tecnico: string;
  dias: number;
  situacao?: string;
  os?: string;
  atendimentoHoras?: number;
  fechadaHa?: number;
  pendencia?: string;
};

/** OS fictícias para `?demo=1` e para o screenshot. A rota sem demo usa o Effort. */
const MODELOS: Modelo[] = [
  { oficina: "REFRIGERAÇÃO", setor: "UTI ADULTO", prioridade: "ALTA (MÁX. 2HS)", tecnico: "Ana Ribeiro", dias: 120 },
  { oficina: "CIVIL/ OBRAS", setor: "CENTRO CIRÚRGICO", prioridade: "ALTA (MÁX. 2HS)", tecnico: "Bruno Alves", dias: 90 },
  { oficina: "TAPEÇARIA", setor: "INTERNAÇÃO 3", prioridade: "ALTO (MÁX. 4HS)", tecnico: "Carla Nunes", dias: 70 },
  { oficina: "HOTELARIA", setor: "APARTAMENTOS", prioridade: "ALTA (MÁX. 2HS)", tecnico: "Diego Martins", dias: 45 },
  { oficina: "TELAS MOSQUITEIRAS", setor: "PEDIATRIA", prioridade: "ALTA (MÁX. 2HS)", tecnico: "Elena Prado", dias: 35 },
  { oficina: "PREVENTIVAS (MANUTENÇÃO)", setor: "COZINHA", prioridade: "ALTA (MÁX. 2HS)", tecnico: "Fabio Luz", dias: 28 },
  { oficina: "OFICINA GERAL", setor: "ALMOXARIFADO", prioridade: "ALTA (MÁX. 2HS)", tecnico: "Helena Dias", dias: 20 },
  { oficina: "REFRIGERAÇÃO", setor: "CME", prioridade: "ALTA (MÁX. 2HS)", tecnico: "Igor Campos", dias: 15 },
  { oficina: "HOTELARIA", setor: "LACTÁRIO", prioridade: "ALTA (MÁX. 2HS)", tecnico: "", dias: 12 },
  { oficina: "CIVIL/ OBRAS", setor: "EMERGÊNCIA", prioridade: "ALTA (MÁX. 2HS)", tecnico: "Ana Ribeiro", dias: 9 },
  { oficina: "TAPEÇARIA", setor: "RECEPÇÃO", prioridade: "ALTA (MÁX. 2HS)", tecnico: "Bruno Alves", dias: 6 },
  { oficina: "REFRIGERAÇÃO", setor: "RAIO-X", prioridade: "ALTA (MÁX. 2HS)", tecnico: "Carla Nunes", dias: 4 },
  { oficina: "REFRIGERAÇÃO", setor: "UTI NEO", prioridade: "ALTA (MÁX. 2HS)", tecnico: "Diego Martins", dias: 2 },
  { oficina: "HOTELARIA", setor: "ENFERMARIA", prioridade: "ALTA (MÁX. 2HS)", tecnico: "Elena Prado", dias: 1 },
  { oficina: "REFRIGERAÇÃO", setor: "FARMÁCIA", prioridade: "NORMAL", tecnico: "Fabio Luz", dias: 100 },
  { oficina: "TAPEÇARIA", setor: "AMBULATÓRIO", prioridade: "NORMAL", tecnico: "Helena Dias", dias: 80 },
  { oficina: "CIVIL/ OBRAS", setor: "LABORATÓRIO", prioridade: "NORMAL", tecnico: "Igor Campos", dias: 61 },
  { oficina: "TELAS MOSQUITEIRAS", setor: "ISOLAMENTO", prioridade: "NORMAL", tecnico: "Ana Ribeiro", dias: 55 },
  { oficina: "HOTELARIA", setor: "ROUPARIA", prioridade: "NORMAL", tecnico: "Bruno Alves", dias: 50 },
  { oficina: "OFICINA GERAL", setor: "MANUTENÇÃO", prioridade: "NORMAL", tecnico: "Carla Nunes", dias: 40 },
  { oficina: "PREVENTIVAS (MANUTENÇÃO)", setor: "CALDEIRA", prioridade: "NORMAL", tecnico: "Diego Martins", dias: 30 },
  { oficina: "REFRIGERAÇÃO", setor: "NUTRIÇÃO", prioridade: "NORMAL", tecnico: "Elena Prado", dias: 22 },
  { oficina: "TAPEÇARIA", setor: "AUDITORIO", prioridade: "NORMAL", tecnico: "Fabio Luz", dias: 16 },
  { oficina: "HOTELARIA", setor: "BERÇÁRIO", prioridade: "NORMAL", tecnico: "Helena Dias", dias: 10 },
  { oficina: "CIVIL/ OBRAS", setor: "CAPELA", prioridade: "NORMAL", tecnico: "Igor Campos", dias: 5 },
  { oficina: "REFRIGERAÇÃO", setor: "COPA", prioridade: "NORMAL", tecnico: "Ana Ribeiro", dias: 1 },
  { oficina: "REFRIGERAÇÃO", setor: "UTI ADULTO", prioridade: "MÉDIA (MÁX. 12 HS)", tecnico: "Bruno Alves", dias: 3 },
  { oficina: "TAPEÇARIA", setor: "INTERNAÇÃO 2", prioridade: "MÉDIA (MÁX. 12 HS)", tecnico: "Carla Nunes", dias: 8 },
  { oficina: "HOTELARIA", setor: "APARTAMENTOS", prioridade: "MÉDIA (MÁX. 12 HS)", tecnico: "Joana Pires", dias: 20 },
  { oficina: "CIVIL/ OBRAS", setor: "FACHADA", prioridade: "MÉDIA (MÁX. 12 HS)", tecnico: "Diego Martins", dias: 40 },
  { oficina: "OFICINA GERAL", setor: "OFICINA", prioridade: "BAIXA (MÁX. 72HS)", tecnico: "Elena Prado", dias: 10 },
  { oficina: "TELAS MOSQUITEIRAS", setor: "VARANDA", prioridade: "BAIXA (MÁX. 72HS)", tecnico: "Fabio Luz", dias: 31 },
  { oficina: "PREVENTIVAS (MANUTENÇÃO)", setor: "TELHADO", prioridade: "BAIXA (MÁX. 72HS)", tecnico: "Helena Dias", dias: 70 },
  { oficina: "ANTECIPAÇÃO DOS SERVIÇOS (MANUTENÇÃO)", setor: "ADMINISTRAÇÃO", prioridade: "", tecnico: "Igor Campos", dias: 20 },
  { oficina: "REFRIGERAÇÃO", setor: "CME", prioridade: "ALTA (MÁX. 2HS)", tecnico: "Ana Ribeiro", dias: 11, situacao: "Aguardando peça" },
  { oficina: "REFRIGERAÇÃO", setor: "CME", prioridade: "ALTA (MÁX. 2HS)", tecnico: "Não entra", dias: 3, situacao: "Fechada", os: "999000001" },
  { oficina: "TAPEÇARIA", setor: "RECEPÇÃO", prioridade: "BAIXA (MÁX. 72HS)", tecnico: "Não entra", dias: 9, situacao: "Cancelada", os: "999000002" },
  { oficina: "ENGENHARIA CLÍNICA", setor: "CC", prioridade: "ALTA (MÁX. 2HS)", tecnico: "Não entra", dias: 40, os: "999000003" },
  { oficina: "CALIBRAÇÃO DE EQUIPAMENTOS", setor: "LAB", prioridade: "NORMAL", tecnico: "Não entra", dias: 50, os: "999000004" },
  { oficina: "REFRIGERAÇÃO", setor: "UTI ADULTO", prioridade: "NORMAL", tecnico: "Ana Ribeiro", dias: 6, atendimentoHoras: 5 },
  { oficina: "REFRIGERAÇÃO", setor: "UTI ADULTO", prioridade: "MÉDIA (MÁX. 12 HS)", tecnico: "Bruno Alves", dias: 12, atendimentoHoras: 30 },
  { oficina: "REFRIGERAÇÃO", setor: "UTI ADULTO", prioridade: "BAIXA (MÁX. 72HS)", tecnico: "Carla Nunes", dias: 20, atendimentoHoras: 10 },
  { oficina: "HOTELARIA", setor: "ROUPARIA", prioridade: "NORMAL", tecnico: "Diego Martins", dias: 4, pendencia: "AGUARDANDO MATERIAL" },
  { oficina: "CIVIL/ OBRAS", setor: "FACHADA", prioridade: "ALTA (MÁX. 2HS)", tecnico: "Elena Prado", dias: 18, pendencia: "AGUARDANDO PEÇA" },
  { oficina: "TAPEÇARIA", setor: "INTERNAÇÃO 3", prioridade: "NORMAL", tecnico: "Fabio Luz", dias: 7, situacao: "Fechada", fechadaHa: 2, atendimentoHoras: 8 },
  { oficina: "REFRIGERAÇÃO", setor: "CME", prioridade: "NORMAL", tecnico: "Helena Dias", dias: 21, situacao: "Fechada", fechadaHa: 6, atendimentoHoras: 12 },
  { oficina: "HOTELARIA", setor: "APARTAMENTOS", prioridade: "BAIXA (MÁX. 72HS)", tecnico: "Igor Campos", dias: 35, situacao: "Fechada", fechadaHa: 14, atendimentoHoras: 48 },
  { oficina: "OFICINA GERAL", setor: "ALMOXARIFADO", prioridade: "NORMAL", tecnico: "Joana Pires", dias: 14, situacao: "Fechada", fechadaHa: 3, atendimentoHoras: 6 },
  { oficina: "ANTECIPAÇÃO DOS SERVIÇOS (MANUTENÇÃO)", setor: "ADMINISTRAÇÃO", prioridade: "NORMAL", tecnico: "Igor Campos", dias: 110, situacao: "Fechada", fechadaHa: 6, atendimentoHoras: 1080 },
];

export function osDemoManutencaoHospitalar(agora: Date): OsMhFonte[] {
  return MODELOS.map((item, indice) => {
    const aberta = subDays(agora, item.dias);
    const fechamento = item.fechadaHa == null ? "" : format(subDays(agora, item.fechadaHa), "dd/MM/yyyy HH:mm");
    const atendimento =
      item.atendimentoHoras == null
        ? ""
        : format(new Date(aberta.getTime() + item.atendimentoHoras * 3_600_000), "dd/MM/yyyy HH:mm");
    return {
      OS: item.os ?? String(260000100 + indice),
      Oficina: item.oficina,
      Setor: item.setor,
      Prioridade: item.prioridade,
      TecnicoResolvedor: item.tecnico,
      Abertura: format(aberta, "dd/MM/yyyy HH:mm"),
      SituacaoDaOS: item.situacao ?? "Aberta",
      DataDoAtendimento: atendimento,
      Fechamento: fechamento,
      PendenciaAberta: item.pendencia ?? "",
      PendenciaAbertaEm: item.pendencia ? format(aberta, "dd/MM/yyyy HH:mm") : "",
    };
  });
}

export function cronogramaDemo(agora: Date): CronogramaItem[] {
  const vazio = {
    Empresa: "HSJ",
    CentroDeCusto: "HSJ",
    Fabricante: "",
    Modelo: "",
    Tag: "",
    DataDaUltima: "",
    Perioridicade: "6",
    Observacao: "",
  };
  return [
    {
      ...vazio,
      Setor: "NUTRIÇÃO",
      Equipamento: "CÂMARA FRIA",
      PlanoDeManutencao: "PREVENTIVA REFRIGERAÇÃO",
      TipoDeManutencao: "M - PREVENTIVA",
      ProximaRealizacao: format(subDays(agora, 12), "dd/MM/yyyy"),
    },
    {
      ...vazio,
      Setor: "COBERTURA",
      Equipamento: "LAJE",
      PlanoDeManutencao: "PREVENTIVA CIVIL",
      TipoDeManutencao: "M - PREVENTIVA",
      ProximaRealizacao: format(addDays(agora, 15), "dd/MM/yyyy"),
    },
    {
      ...vazio,
      Setor: "TELHADO",
      Equipamento: "CALHA",
      PlanoDeManutencao: "PREVENTIVA PREDIAL",
      TipoDeManutencao: "M - PREVENTIVA",
      ProximaRealizacao: format(addDays(agora, 70), "dd/MM/yyyy"),
    },
    {
      ...vazio,
      Setor: "UTI",
      Equipamento: "MONITOR",
      PlanoDeManutencao: "PREVENTIVA EQUIPAMENTOS",
      TipoDeManutencao: "A - PREVENTIVA",
      ProximaRealizacao: format(subDays(agora, 5), "dd/MM/yyyy"),
    },
  ];
}
