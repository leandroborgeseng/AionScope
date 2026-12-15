export type TelaMh = "painel" | "indicadores";

export function hrefManutencaoHospitalar(tela: TelaMh, oficina: string | null, demo: boolean) {
  const base = tela === "indicadores" ? "/sala/manutencao-hospitalar/indicadores" : "/sala/manutencao-hospitalar";
  const query = new URLSearchParams();
  if (oficina) query.set("oficina", oficina);
  if (demo) query.set("demo", "1");
  const texto = query.toString();
  return texto ? `${base}?${texto}` : base;
}
