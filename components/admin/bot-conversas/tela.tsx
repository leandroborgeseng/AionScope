"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSessaoAdmin } from "@/hooks/use-sessao-admin";
import { TEXTO_SEM_PERMISSAO, TEXTO_TOAST_REVELAR } from "@/lib/bot/apresentacao";
import { formatarTelefoneCompleto } from "@/lib/bot/telefone";

type Linha = {
  id: string;
  usuarioId: string;
  telefoneMascarado: string;
  nome: string;
  setor: string | null;
  perguntadoEm: string;
  pergunta: string;
  resposta: string | null;
  respondidaEm: string | null;
  tempoRespostaSegundos: number | null;
  tokensEntrada: number | null;
  tokensSaida: number | null;
  bloqueio: string;
};

type Lista = { data: Linha[]; pagina: number; limite: number; total: number };

const BLOQUEIOS = [
  { valor: "", rotulo: "Todos" },
  { valor: "nenhum", rotulo: "Nenhum" },
  { valor: "guardrail", rotulo: "Guardrail" },
  { valor: "permissao", rotulo: "Permissão" },
  { valor: "limite", rotulo: "Limite" },
] as const;

function quando(iso: string | null) {
  if (!iso) return "—";
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  }).format(data);
}

function tempo(segundos: number | null) {
  if (segundos == null) return "—";
  if (segundos < 60) return `${segundos} s`;
  const min = Math.floor(segundos / 60);
  const resto = segundos % 60;
  return resto ? `${min} min ${resto} s` : `${min} min`;
}

export function TelaBotConversas() {
  const sessao = useSessaoAdmin();
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [setor, setSetor] = useState("");
  const [pessoa, setPessoa] = useState("");
  const [bloqueio, setBloqueio] = useState("");
  const [pagina, setPagina] = useState(1);
  const [aplicado, setAplicado] = useState({ de: "", ate: "", setor: "", pessoa: "", bloqueio: "" });
  const [revelado, setRevelado] = useState<{ usuarioId: string; telefone: string } | null>(null);
  const [aviso, setAviso] = useState("");

  const lista = useQuery({
    queryKey: ["admin", "bot-conversas", aplicado, pagina],
    enabled: !sessao.carregando && sessao.logado,
    queryFn: async () => {
      const qs = new URLSearchParams();
      if (aplicado.de) qs.set("de", aplicado.de);
      if (aplicado.ate) qs.set("ate", aplicado.ate);
      if (aplicado.setor) qs.set("setor", aplicado.setor);
      if (aplicado.pessoa) qs.set("pessoa", aplicado.pessoa);
      if (aplicado.bloqueio) qs.set("bloqueio", aplicado.bloqueio);
      qs.set("pagina", String(pagina));
      qs.set("limite", "20");
      const resposta = await fetch(`/api/cadastros/bot-conversas?${qs.toString()}`, { cache: "no-store" });
      const json = (await resposta.json()) as { ok?: boolean; message?: string; data?: Linha[]; pagina?: number; limite?: number; total?: number };
      if (resposta.status === 401 || resposta.status === 403) {
        const erro = new Error(TEXTO_SEM_PERMISSAO);
        erro.name = "sem-acesso";
        throw erro;
      }
      if (!resposta.ok || !json.ok || !Array.isArray(json.data)) throw new Error(json.message || "Não foi possível carregar.");
      return { data: json.data, pagina: json.pagina ?? 1, limite: json.limite ?? 20, total: json.total ?? json.data.length } satisfies Lista;
    },
  });

  async function revelar(usuarioId: string) {
    setAviso("");
    const resposta = await fetch(`/api/cadastros/bot-usuarios/${usuarioId}/telefone`, { method: "POST" });
    const json = (await resposta.json()) as { ok?: boolean; data?: { telefone?: string }; message?: string };
    if (!resposta.ok || !json.ok || !json.data?.telefone) {
      setAviso(json.message || "Não foi possível revelar o número.");
      return;
    }
    setRevelado({ usuarioId, telefone: json.data.telefone });
    setAviso(TEXTO_TOAST_REVELAR);
    window.setTimeout(() => {
      setRevelado((atual) => (atual?.usuarioId === usuarioId ? null : atual));
    }, 30_000);
  }

  const total = lista.data?.total ?? 0;
  const limite = lista.data?.limite ?? 20;
  const paginas = Math.max(1, Math.ceil(total / limite));
  const semAcesso = lista.error?.name === "sem-acesso";

  return (
    <div className="space-y-4">
      <PageHeader
        title="Bot · conversas"
        description="Perguntas e respostas do assistente. O telefone fica mascarado. Abrir esta lista grava auditoria, sem o texto da conversa."
      />
      <form
        className="grid gap-3 rounded-xl border border-aion-line bg-white p-4 md:grid-cols-6"
        onSubmit={(evento) => {
          evento.preventDefault();
          setPagina(1);
          setAplicado({ de, ate, setor: setor.trim(), pessoa: pessoa.trim(), bloqueio });
        }}
      >
        <label className="flex flex-col gap-1 text-sm text-aion-ink">
          De
          <Input type="date" value={de} onChange={(evento) => setDe(evento.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm text-aion-ink">
          Até
          <Input type="date" value={ate} onChange={(evento) => setAte(evento.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm text-aion-ink">
          Setor
          <Input value={setor} onChange={(evento) => setSetor(evento.target.value)} placeholder="UTI ZZTESTE" />
        </label>
        <label className="flex flex-col gap-1 text-sm text-aion-ink">
          Pessoa
          <Input value={pessoa} onChange={(evento) => setPessoa(evento.target.value)} placeholder="Nome ZZTESTE" />
        </label>
        <label className="flex flex-col gap-1 text-sm text-aion-ink">
          Bloqueio
          <select
            className="mt-1 h-9 w-full rounded-lg border border-aion-line bg-white px-2 text-sm"
            value={bloqueio}
            onChange={(evento) => setBloqueio(evento.target.value)}
          >
            {BLOQUEIOS.map((item) => (
              <option key={item.valor} value={item.valor}>
                {item.rotulo}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end">
          <Button type="submit">Filtrar</Button>
        </div>
      </form>
      {aviso ? <p className="text-sm text-aion-ink">{aviso}</p> : null}
      {semAcesso ? <p className="text-sm text-aion-ink">{TEXTO_SEM_PERMISSAO}</p> : null}
      {lista.isError && !semAcesso ? <p className="text-sm text-rose-700">{lista.error.message}</p> : null}
      {lista.isLoading ? <p className="text-sm text-aion-muted">Carregando…</p> : null}
      {lista.isSuccess && lista.data.data.length === 0 ? (
        <p className="text-sm text-aion-muted">Nenhuma conversa neste filtro.</p>
      ) : null}
      {lista.isSuccess && lista.data.data.length > 0 ? (
        <div className="overflow-x-auto rounded-xl border border-aion-line bg-white">
          <table className="min-w-[960px] w-full text-left text-sm text-aion-ink">
            <thead className="border-b border-aion-line bg-aion-mist/60 text-xs uppercase tracking-wide">
              <tr>
                <th className="px-3 py-2 font-medium">Quando</th>
                <th className="px-3 py-2 font-medium">Pessoa</th>
                <th className="px-3 py-2 font-medium">Setor</th>
                <th className="px-3 py-2 font-medium">Pergunta</th>
                <th className="px-3 py-2 font-medium">Resposta</th>
                <th className="px-3 py-2 font-medium">Tempo</th>
                <th className="px-3 py-2 font-medium">Tokens</th>
                <th className="px-3 py-2 font-medium">Bloqueio</th>
              </tr>
            </thead>
            <tbody>
              {lista.data.data.map((linha) => {
                const numero =
                  revelado?.usuarioId === linha.usuarioId ? formatarTelefoneCompleto(revelado.telefone) : linha.telefoneMascarado;
                return (
                  <tr key={linha.id} className="border-b border-aion-line/70 align-top">
                    <td className="px-3 py-2 whitespace-nowrap">{quando(linha.perguntadoEm)}</td>
                    <td className="px-3 py-2">
                      <div>{linha.nome}</div>
                      <div className="text-aion-muted">{numero}</div>
                      <button type="button" className="text-xs text-aion-blue underline" onClick={() => void revelar(linha.usuarioId)}>
                        Revelar
                      </button>
                    </td>
                    <td className="px-3 py-2">{linha.setor || "—"}</td>
                    <td className="px-3 py-2 max-w-xs">{linha.pergunta}</td>
                    <td className="px-3 py-2 max-w-xs">
                      <div>{linha.resposta || "—"}</div>
                      {linha.respondidaEm ? <div className="text-xs text-aion-muted">{quando(linha.respondidaEm)}</div> : null}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">{tempo(linha.tempoRespostaSegundos)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {linha.tokensEntrada == null && linha.tokensSaida == null
                        ? "—"
                        : `${linha.tokensEntrada ?? "—"} / ${linha.tokensSaida ?? "—"}`}
                    </td>
                    <td className="px-3 py-2">{linha.bloqueio}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      {lista.isSuccess && total > limite ? (
        <div className="flex items-center gap-2 text-sm">
          <Button type="button" variant="outline" disabled={pagina <= 1} onClick={() => setPagina((atual) => atual - 1)}>
            Anterior
          </Button>
          <span>
            Página {pagina} de {paginas}
          </span>
          <Button type="button" variant="outline" disabled={pagina >= paginas} onClick={() => setPagina((atual) => atual + 1)}>
            Próxima
          </Button>
        </div>
      ) : null}
    </div>
  );
}
