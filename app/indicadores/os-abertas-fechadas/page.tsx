import { redirect } from "next/navigation";

/** Rota antiga do indicador removido → hub de indicadores. */
export default function OsAbertasFechadasRedirect() {
  redirect("/indicadores");
}
