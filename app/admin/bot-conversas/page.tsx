import type { Metadata } from "next";
import { TelaBotConversas } from "@/components/admin/bot-conversas/tela";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Bot · conversas · AionScope",
};

export default function PaginaBotConversas() {
  return <TelaBotConversas />;
}
