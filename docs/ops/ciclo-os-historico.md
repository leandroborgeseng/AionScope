# Ciclo de vida: histórico de OS e feriados do SLA

## Histórico de OS (migration 024, aditiva)
- A API de OS só devolve até `DoisAnosCorrente` (24 meses). `Todos` dá HTTP 500/timeout, `TresAnosCorrente` dá 400 e a listagem não aceita `dataInicio`/`dataFim` (só o enum `periodo`). Não há como obter o 3º ano pela API.
- Por isso cada carga da Sala grava as OS na tabela `os_historico` (upsert por número da OS; só OS, Tag, Abertura e tipos; sem responsável, custo ou setor). Nada é apagado.
- O Ciclo de vida e o PDF contam API + histórico. A janela vale `24 + meses desde a primeira carga guardada`, no teto de 36. Em 3/12/2026 (primeira carga) ela é de 24 meses e chega a 36 em 3/12/2027. O PDF e a tela mostram a janela real ("OS 30 meses").
- Sem backfill: não existe filtro de data. Não há endpoint nem script de carga; nada roda no boot.

## Feriados automáticos (`lib/ec/feriados.ts`)
- Nacionais fixos, Carnaval (seg/ter), Sexta-feira Santa e Corpus Christi (pela Páscoa), 9/7 (SP) e, em Franca/SP, 28/11 e 8/12 (Lei municipal 1.547/1967 com a Lei 6.730/2006).
- `EC_FERIADOS` soma datas extras. `EC_FERIADOS_AUTOMATICOS=0` desliga os automáticos.
- `EC_HORA_INICIO`/`EC_HORA_FIM` vazio, inválido ou invertido volta ao padrão 7–17h.
