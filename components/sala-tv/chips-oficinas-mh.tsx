import { MH_OFICINAS_POR_PAGINA, type OficinaChipMh } from "@/lib/manutencao-hospitalar/agregar";
import { PERIODOS_MH, type PeriodoMh } from "@/lib/manutencao-hospitalar/periodo";
import { hrefManutencaoHospitalar, type TelaMh } from "@/lib/manutencao-hospitalar/rotas";
import { normalizeOficina } from "@/lib/pbi/oficina-ec";

function paginas(total: number, tamanho: number) {
  return Math.max(1, Math.ceil(total / tamanho));
}

function fatia<T>(itens: T[], pagina: number, tamanho: number) {
  if (itens.length <= tamanho) return itens;
  const n = paginas(itens.length, tamanho);
  const indice = ((pagina % n) + n) % n;
  return itens.slice(indice * tamanho, indice * tamanho + tamanho);
}

export function ChipsOficinasMh({
  tela,
  demo,
  oficinas,
  selecionada,
  ausente,
  pagina,
  periodo,
}: {
  tela: TelaMh;
  demo: boolean;
  oficinas: OficinaChipMh[];
  selecionada: string | null;
  ausente: boolean;
  pagina: number;
  periodo: PeriodoMh;
}) {
  const visiveis = fatia(oficinas, pagina, MH_OFICINAS_POR_PAGINA);
  const falta = !ausente && selecionada && !visiveis.some((oficina) => oficina.nome === selecionada)
    ? oficinas.find((oficina) => oficina.nome === selecionada)
    : undefined;
  const chips = falta ? [...visiveis.slice(0, -1), falta] : visiveis;
  const n = paginas(oficinas.length, MH_OFICINAS_POR_PAGINA);
  const indice = n <= 1 ? 0 : ((pagina % n) + n) % n;
  const total = oficinas.reduce((soma, oficina) => soma + oficina.abertas, 0);
  const ativo = (nome: string | null) => {
    if (!nome) return !selecionada;
    return normalizeOficina(nome) === normalizeOficina(selecionada);
  };

  return (
    <nav className="sala-mh-chips" aria-label="Oficinas">
      <a className={ativo(null) ? "sala-pill ativa" : "sala-pill"} href={hrefManutencaoHospitalar(tela, null, demo, periodo)}>
        <span className="sala-mh-chip-nome">Todas</span>
        <b className="sala-mh-chip-n">{total}</b>
      </a>
      {chips.map((oficina) => (
        <a
          key={oficina.nome}
          className={ativo(oficina.nome) ? "sala-pill ativa" : "sala-pill"}
          href={hrefManutencaoHospitalar(tela, oficina.nome, demo, periodo)}
          title={oficina.nome}
          aria-current={ativo(oficina.nome) ? "page" : undefined}
        >
          <span className="sala-mh-chip-nome">{oficina.nome}</span>
          <b className="sala-mh-chip-n">{oficina.abertas}</b>
        </a>
      ))}
      {n > 1 ? <span className="sala-mh-pagina">{indice + 1}/{n}</span> : null}
      {tela === "indicadores" ? (
        <span className="sala-mh-periodos" role="group" aria-label="Período">
          {PERIODOS_MH.map((meses) => (
            <a
              key={meses}
              className={periodo === meses ? "sala-pill ativa" : "sala-pill"}
              href={hrefManutencaoHospitalar(tela, selecionada, demo, meses)}
              aria-current={periodo === meses ? "page" : undefined}
              title={`Últimos ${meses} meses`}
            >
              {meses}m
            </a>
          ))}
        </span>
      ) : null}
    </nav>
  );
}
