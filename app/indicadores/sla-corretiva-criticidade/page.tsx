import { redirect } from "next/navigation";

/** Rota antiga → % 1º atendimento por criticidade do parque. */
export default function SlaCorretivaCriticidadeRedirect() {
  redirect("/indicadores/sla-criticidade");
}
