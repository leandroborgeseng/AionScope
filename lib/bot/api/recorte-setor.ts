/**
 * O que o perfil de setor pode ver do cronograma.
 * Vencido (vencida=true) e fora do plano (sem plano, ou sem próxima de
 * preventiva, calibração e segurança elétrica) não entram na lista nem na conta.
 * Só Manutenção não passa por aqui. Diretoria e os demais passam.
 */
import type { DatasTag } from "@/lib/pbi/cronograma-datas";

const VAZIO: DatasTag["preventiva"] = {
  ultima: null,
  proxima: null,
  motivo: null,
  vencida: false,
  mes: null,
  plano: "",
};

function semProxima(datas: DatasTag) {
  return !datas.preventiva.proxima && !datas.tse.proxima && !datas.calibracao.proxima;
}

/** null = o equipamento inteiro fica de fora da resposta e da contagem. */
export function recortarParaSetor(datas: DatasTag, temPlano: boolean, restringir: boolean): DatasTag | null {
  if (!restringir) return datas;
  if (!temPlano || semProxima(datas)) return null;
  const limpa: DatasTag = {
    preventiva: datas.preventiva.vencida ? { ...VAZIO } : datas.preventiva,
    tse: datas.tse.vencida ? { ...VAZIO } : datas.tse,
    calibracao: datas.calibracao.vencida ? { ...VAZIO } : datas.calibracao,
  };
  if (semProxima(limpa)) return null;
  return limpa;
}
