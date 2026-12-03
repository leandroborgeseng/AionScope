# Ciclo de vida · EOL, EOS e investimentos

## TV (`/sala/ciclo-de-vida`)

- **Valor de substituição do parque:** KPI no topo (`ciclo.valorSubstituicaoParque` / `valorSubstituicaoParqueNumero`) — soma ValorDeSubstituicao (fallback aquisição) dos ativos.
- **EOL (EndOfLife):** gráfico superior de 10 anos (ano corrente+1 … +10). Clique no ano → overlay com lista; chip **EOL YYYY**.
- **EOS (EndOfService):** gráfico imediatamente abaixo, mesma linguagem visual (azul/âmbar). Clique → chip **EOS YYYY**. EOS é o sinal mais crítico para peça/suporte.
- Em cada barra (EOL e EOS): quantidade + **% do valor do parque** (`investimento / valorSubstituicaoParqueNumero`). Hover/title: valor em BRL + qtd.
- **FIM DE SERVIÇO PRÓXIMO:** lista secundária baseada em **EndOfService** (vencido ou no horizonte), não EndOfLife. Payload legado: `fimDeVida` / `quantidadeFimDeVida`.
- Snapshot: `ciclo.previsaoEol` e `ciclo.previsaoEos` (quantidade, `investimento` = soma ValorDeSubstituicao, `itens[]` para drill).
- Botão **Relatório de investimentos** abre nova aba.
- Botão **Exportar PDF** (filtros de setor e ano; o ano clicado na barra entra pré-selecionado). O PDF repete os indicadores da tela e, nas páginas seguintes, a lista de equipamentos. Substituíveis (`ValorDeSubstituicao` > 0) mostram as OS geradas nos últimos 24 meses (a API de OS não entrega 3 anos: `periodo=Todos` devolve HTTP 500; o maior período que responde é `DoisAnosCorrente`). O detalhe sai agrupado por setor, com subtotais.

## PDF

- Rota `GET /api/sala/ciclo-de-vida/pdf` (mesma sessão do painel que abre a tela).
- Logotipo `public/aion-logo.png`, cores de `docs/design/sala/tokens.css`, fonte Outfit.
- Criptografia AES-256, sem senha de abertura, impressão permitida. Senha de proprietário aleatória por arquivo: não é logada, devolvida nem gravada.
- `PDF_TITULAR` (opcional, ver `.env.example`): linha do titular na marca d'água e no rodapé. Ausente ou vazia, o PDF segue sem essa linha.

## Relatório (`/sala/ciclo-de-vida/investimentos`)

HTML interativo (não é a TV escalada):

- Gráfico + tabela de investimento anual se o parque for substituído no ano de **EOL** vs **EOS**.
- Filtro: Só EOL / Só EOS / Ambos (horizonte fixo 10 anos).
- Clique no ano → detalhe dos equipamentos.
- **Exportar PDF** = `window.print()` (Salvar como PDF no diálogo do navegador).
- Fonte: mesmo snapshot da Sala (`/api/sala/snapshot`), equipamentos médicos ATIVOS EC. Demo: `?demo=1`.

## Drill ids

| Bloco | Id | Chip |
|---|---|---|
| Barras EOL | `ciclo.eol.{ano}` | EOL YYYY |
| Barras EOS | `ciclo.eos.{ano}` | EOS YYYY |
