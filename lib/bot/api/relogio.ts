/** Relógio da API do bot. Teste troca o instante; produção usa o relógio real. */
let atual: () => Date = () => new Date();

export function agoraDaApi() {
  return atual();
}

export function definirAgoraDaApi(instante: Date | null) {
  atual = instante ? () => instante : () => new Date();
}
