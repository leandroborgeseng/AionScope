import type { Metadata } from "next";
import { TelaManutencaoHospitalar } from "@/components/sala-tv/tela-manutencao-hospitalar";
import { carregarManutencaoHospitalar } from "@/lib/manutencao-hospitalar/carregar";
import { cronogramaDemo, osDemoManutencaoHospitalar } from "@/lib/manutencao-hospitalar/demo";
import { montarIndicadoresManutencaoHospitalar } from "@/lib/manutencao-hospitalar/indicadores";
import { relogioSala } from "@/lib/manutencao-hospitalar/relogio";
import { nowInSaoPaulo } from "@/lib/pbi/dates";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Indicadores · Manutenção hospitalar",
};

function primeiro(valor: string | string[] | undefined) {
  const item = Array.isArray(valor) ? valor[0] : valor;
  return typeof item === "string" ? item : "";
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ oficina?: string | string[]; demo?: string | string[] }>;
}) {
  const params = await searchParams;
  const demo = primeiro(params.demo) === "1";
  const oficina = primeiro(params.oficina);
  const agora = nowInSaoPaulo();
  const carga = demo
    ? {
        itens: osDemoManutencaoHospitalar(agora),
        cronograma: cronogramaDemo(agora),
        aviso: null,
        agora,
        minutos: 0,
      }
    : await carregarManutencaoHospitalar(agora);
  const indicadores = montarIndicadoresManutencaoHospitalar(carga.itens, carga.cronograma, carga.agora, oficina);

  return (
    <TelaManutencaoHospitalar
      tela="indicadores"
      oficinaQuery={oficina}
      painel={null}
      indicadores={indicadores}
      aviso={carga.aviso}
      demo={demo}
      minutos={carga.minutos}
      relogioInicial={relogioSala()}
    />
  );
}
