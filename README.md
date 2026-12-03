# AionScope

Dashboard de Engenharia Clínica (Indicadores EC — SJH).

Dashboard interno do Hospital e Maternidade São Joaquim que consome as APIs REST de Power BI da GlobalThings (`https://sjh.globalthings.net`). As chaves ficam só no servidor (API Routes do Next.js).

## Stack

- Next.js 16 (App Router) + TypeScript
- Tailwind CSS 4
- TanStack Query + TanStack Table
- Recharts
- SQLite (`better-sqlite3`) para parque e contratos

## Como rodar

É necessário Node.js 20+. Se o `node` não estiver no PATH, use o binário já presente em outros projetos da máquina ou instale via [nodejs.org](https://nodejs.org).

```bash
cp .env.example .env.local
# preencha os tokens PBI_* (já há um .env.local de desenvolvimento)
npm install
npm run dev
```

Abra [http://localhost:3000](http://localhost:3000).

## Docker e Railway

```bash
cp .env.example .env   # preencha os tokens PBI_* (o Compose lê `.env`, não `.env.local`)
docker compose up --build
```

Persistência: SQLite em `/data/aionscope.sqlite` (Compose: volume `aion-data`). Localmente, se `/data` não existir, o app usa `data/aionscope.sqlite` no workspace.

No Railway: deploy do `Dockerfile` + **Volume** em **Settings → Volumes** montado em **`/data`** (obrigatório — sem isso API/uploads somem no redeploy) + `DATABASE_PATH=/data/aionscope.sqlite` nas Variables (junto com os tokens `PBI_*`). O `PORT` é injetado pela plataforma; não commite `.env` nem tokens. Diagnóstico: `GET /api/v1/health?persistencia=1` — ver `docs/ops/persistencia-railway.md`.

## Páginas

| Rota | Conteúdo |
| --- | --- |
| `/` | Visão geral (KPIs + drill-down) |
| `/cronograma` | Preventiva, status calculado, OS da tag |
| `/corretivas` | SLA, Pareto, monitores, tabela de OS |
| `/disponibilidade` | Série mensal, ranking, alerta de parado sem OS |
| `/parque` | ANVISA, fim de vida, criticidade |
| `/documentacao` | Anexos de equipamento e OS + CSV |
| `/sala` | TV da EC (1920×1080, rotação de telas) |
| `/sala/registros` | Cadastro manual: impedimentos, P04–P07, melhorias, feriados |
| `/indicadores/treinamentos-bombas` | Treinamentos bombas B. Braun (KPIs, setores, tabela, evidências) |
| `/etiquetas` | Etiquetas Prev/Cal/TSE (abertas + fechadas do mês p/ reimpressão) + QR Effort/ficha vida + Niimbot B1 |
| `/equipamentos/[tag]` | Ficha vida do equipamento (fallback do QR) |
| `/sala/treinamentos` | TV — resumo de treinamentos B. Braun (sem nomes) |
| `/sala/ordens-compra` | Ordens formais do robô E-Mails Compras (filtros + categoria) |

Filtros ficam na URL (`?from=&to=&empresas=&setores=...`) para compartilhar a visão.

## Sala TV (quiosque)

Rota fullscreen `/sala` para TV 1920×1080. Snapshot em `/api/sala/snapshot` (cache 60s). Dados PBI da empresa `2` (HSJ) por padrão.

Horário útil da EC: **seg–sex 07:00–17:00** (`EC_HORA_INICIO` / `EC_HORA_FIM`). Fora disso a TV mostra plantão da Manutenção. O indicador de % 1º atendimento no prazo (`/indicadores/sla-criticidade`) usa esse mesmo expediente e só conta OS abertas a partir de **01/08/2026**. Feriados nacionais automáticos ficam para uma evolução; hoje: `EC_FERIADOS` (lista `YYYY-MM-DD`) e/ou tabela em `/sala/registros`.

Compras por e-mail (Outlook AION): configure o app no Entra (`docs/sala/m365-setup.md`) e as variáveis `M365_*` no Coolify. Enquanto isso, a tela `/sala/compras` fica no funil vazio.

No Coolify: volume persistente em `/data` + `DATABASE_PATH=/data/aionscope.sqlite`.

Quiosque típico: Chromium em kiosk apontando para `https://…/sala`, com `PBI_*` e `PBI_DEFAULT_EMPRESA_IDS=2` no ambiente.

O botão **Exportar PDF** em `/sala/ciclo-de-vida` gera o relatório no servidor (mesma sessão da tela). O arquivo usa AES-256, abre sem senha e permite impressão; copiar, extrair, modificar e anotar ficam desligados. A marca d'água leva o usuário da sessão e a data/hora em `America/Sao_Paulo`. `PDF_TITULAR`, se preenchida, acrescenta uma linha de identificação do titular na marca d'água e no rodapé. Vazia ou ausente, essa linha não sai. O valor não entra no git nem em log.
## Endpoints pendentes

Três rotas existem no código e tentam a API de verdade. Enquanto o upstream responder 401/404, a UI mostra o banner *Aguardando liberação do suporte GlobalThings*:

- `/api/pbi/v1/tempo_de_parada_medio`
- `/api/pbi/v1/disponibilidade_equipamento`
- `/api/pbi/v1/oficina` (oficinas hoje vêm da listagem de OS)

## Disponibilidade mês a mês

Esse endpoint exige `empresasId`. O São Joaquim é o id `2` (`PBI_DEFAULT_EMPRESA_IDS`). O id `1` é outro parque.

## Cache

As API Routes guardam respostas em memória por 15 minutos (`PBI_CACHE_SECONDS=900`) para não sobrecarregar a GlobalThings. O cadastro de **equipamentos** usa TTL longo (`PBI_CACHE_EQUIPAMENTOS_SECONDS`, padrão 12h) com cache em disco no volume (`/data/pbi-cache`), porque o parque muda pouco.

## Login do site

O site inteiro pede um usuário e uma senha (`AIONSCOPE_PAINEL_USUARIO`, `AIONSCOPE_PAINEL_SENHA`) assinados com `SESSION_SECRET` (mínimo 32 caracteres). Sem qualquer uma dessas variáveis, nada protegido abre. A sessão de administrador dos contratos (`CONTRATOS_ADMIN_PASSWORD`) continua obrigatória nas escritas, por cima desse login.

O cookie leva um `j`. O logout do painel e o "sair do admin" revogam só essa sessão até o teto de 8 horas. Outra sessão segue válida. A rotação de `AIONSCOPE_PAINEL_GERACAO` continua invalidando todas. Detalhe em `docs/ops/login-painel.md`.

As escritas autenticadas pelo cookie (Sala, contratos, parque, evidências e o cadastro do bot) exigem `Origin` em `AIONSCOPE_ORIGENS_PERMITIDAS`. Sem a lista, essas mutações respondem 403. O GET não usa a lista.

`AIONSCOPE_PBI_TOKEN` é opcional. Se estiver definido, `GET /api/pbi/*` exige o mesmo valor em `Authorization: Bearer` ou `X-PBI-Token`, comparado em tempo constante, além da sessão. Se a variável não estiver definida, o proxy não muda: a sessão do painel continua recebendo o payload completo. O site não embute esse token.

Ficam de fora do cookie: `/login`, `/api/v1/health`, `/convite/<token>`, os arquivos de `public/` e `/_next/static`, e a API do robô `/api/v1/ordens-compra` (ela segue exigindo `ORDENS_COMPRA_API_KEY`). Detalhe em `docs/ops/login-painel.md`.

## Convite do grupo (pré-cadastro do bot)

A página pública fica em `/convite/<token>`. O host do link **não está no código**: o admin monta a URL com `AIONSCOPE_CONVITE_ORIGEM` (esquema + host, sem caminho). Em produção o valor é o domínio público do AionScope confirmado pelo DevOps.

`TRUST_CF_CONNECTING_IP` controla o limite por IP do formulário. O padrão é `false`: o header `CF-Connecting-IP` é ignorado e vale o IP da conexão (último `X-Forwarded-For` ou `x-real-ip`). Na produção, o Traefik passa a aceitar só as faixas da Cloudflare; aí a variável fica `true`. Sem esse filtro, deixe `false`.

O limite padrão é 60 envios por IP a cada 15 minutos e 5 por telefone a cada 60 minutos (`AIONSCOPE_CONVITE_LIMITE_IP`, `AIONSCOPE_CONVITE_LIMITE_IP_MS`, `AIONSCOPE_CONVITE_LIMITE_TELEFONE`, `AIONSCOPE_CONVITE_LIMITE_TELEFONE_MS`). A validade do link nasce em 7 dias e o admin pode alterar.
