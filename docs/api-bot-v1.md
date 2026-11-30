# API do bot (`/api/bot/v1`)

As rotas de dado são só leitura (GET). O POST existe só em `/api/bot/v1/conversa/*` (triagem e registro da resposta), com o mesmo Bearer. Nas outras rotas, POST, PUT, PATCH e DELETE respondem 405. Os dados de OS, equipamento e cronograma saem da cópia em `pbi_cache`. A chamada não consulta o Effort.

O cookie do painel não entra aqui. `/api/cadastros/bot-usuarios` continua exigindo a sessão de administrador.

## Variáveis

| Variável | Uso |
| --- | --- |
| `AIONSCOPE_BOT_TOKEN` | Bearer. Sem ela, ou com menos de 32 caracteres, toda rota responde 503. Fica só no ambiente (Railway), nunca no código. |
| `AIONSCOPE_BOT_AJUDA_EFFORT_CALIBRACAO` | Texto de `comoConsultarNoEffort`. Vazia ou ausente, o campo vem `null`. |
| `AIONSCOPE_BOT_LIMITE` | Chamadas por janela, por token e por pessoa. Padrão 600. Em `/health` o limite é só do token. A triagem também consome esta cota técnica. |
| `AIONSCOPE_BOT_LIMITE_MS` | Janela em milissegundos. Padrão 60000. |
| `AIONSCOPE_BOT_CONVERSA_ATIVA` | Liga a triagem e o registro da resposta. Ausente ou diferente de `true`/`1`, os dois POST de `/conversa` respondem 503 `desativado` e não gravam nada. Padrão desligado. Os GET da v1 não mudam. |
| `AIONSCOPE_BOT_PERGUNTAS_HORA` | Perguntas com decisão `permitido` por pessoa, na última hora. Padrão 10. Vazio, não numérico ou `<= 0` cai no padrão. |
| `AIONSCOPE_BOT_PERGUNTAS_DIA` | O mesmo, no dia de Brasília. Padrão 30. Valor inválido cai no padrão. |
| `AIONSCOPE_BOT_CONVERSA_RETENCAO_DIAS` | Apaga conversas mais antigas que este prazo. Padrão 365. Valor inválido cai em 365. A limpeza roda no processo (subida e agendador), uma vez por dia. |

Deploy em produção só com OK do Leandro. Esta API não envia mensagem nem lote.

## Chamada

`GET /health` exige só o Bearer. O cabeçalho `X-Bot-Telefone` não é obrigatório nessa rota.

```bash
curl -sS -H "Authorization: Bearer token-ficticio-zzteste-0123456789abcd" \
  "https://scope.aion.eng.br/api/bot/v1/health"
```

Nas outras rotas, o telefone precisa estar cadastrado, ativo e aprovado. Duas grafias do mesmo número (com ou sem `+55`, com ou sem o nono dígito) caem no mesmo cadastro. `GET /api/bot/v1/usuario` usa a mesma normalização e devolve a situação real.

## Escopo

Engenharia clínica e equipamentos médicos. A comparação da oficina é normalizada: sem acento, sem diferença de caixa e com espaços extras colapsados.

Entra a oficina exatamente `ENGENHARIA CLÍNICA`.

Também entram duas oficinas em que a cópia registra preventiva e calibração de equipamento médico fora desse nome (as mesmas do volume de plano): `PREVENTIVA EQUIPAMENTOS` e `CALIBRAÇÃO DE EQUIPAMENTOS`. Refrigeração, predial, obras e preventiva de manutenção predial ficam de fora.

A visão `/os/por-setor` é mais estreita na oficina: só `ENGENHARIA CLÍNICA`. No tipo, corretiva é toda OS que não é calibração, preventiva nem TSE (segurança elétrica). Compra, manutenção externa, tipo vazio e OS sem equipamento entram. O mesmo vale para `resumo.corretivas` e para `/os?abertas=1&tipo=corretiva`.

O cronograma da cópia não traz oficina no tipo. Linha sem `Oficina` permanece. Se o campo vier preenchido e a oficina estiver fora do recorte, a linha sai. OS e tag fora do recorte respondem o mesmo 404 de quem não existe (`Não encontrei.`), sem dizer que o registro existe.

## Setor

A busca ignora acento, caixa e espaços extras. Igualdade fecha um nome só: `CENTRO CIRÚRGICO - 10A` não traz o Ambulatorial. Sem igualdade, a consulta entra como prefixo do nome oficial a partir de 3 caracteres. `Centro Cirúrgico` casa `CENTRO CIRÚRGICO - 10A` e `CENTRO CIRÚRGICO AMBULATORIAL - 97`, e não casa `FARMÁCIA SATÉLITE CENTRO CIRÚRGICO - 17B`. O código no começo ou no fim (`NOME - 19`) também casa. Um pedaço de 1 ou 2 letras não varre o catálogo pelo prefixo (o apelido é que expande `CC`).

Apelidos ficam na tabela `bot_setor_apelido` (`apelido`, `nome`). A migration 019 grava `CC` → `Centro Cirúrgico`. A 021 grava `CME` → `CENTRAL DE MATERIAIS E ESTERILIZAÇÃO`. `CTI` e `CTI infantil` apontam, no código, para o setor exato `UTI INFANTIL - 8`. Não são sinônimo de UTI genérica: se o catálogo também tiver UTI adulto, os dois apelidos continuam na UTI infantil. Uma linha da tabela com o mesmo apelido não troca esse alvo. O alvo usa a mesma regra da busca (prefixo do nome oficial). Por isso `CC` deixa de responder 404 quando o Effort só tem o nome com sufixo, e não inclui a Farmácia Satélite. Um apelido com mais de um nome, ou um nome que casa vários setores, devolve candidatos. Novo apelido é um `INSERT` nessa tabela; esta versão não tem tela para isso.

Zero nomes: HTTP 404, `status: "nao_encontrado"`, mensagem `setor não encontrado`, sem lista. Dois a cinco: HTTP 200, `status: "ambiguo"` e a lista numerada, com o nome em maiúsculas. Mais de cinco: HTTP 200, `status: "refinar"`, sem a lista. Setor que casou e não tem dado no ano ou nas abertas devolve a lista vazia (ou `meses: []` e `equipamentos: []`), com o resumo no caso das OS — inclusive `/os/por-setor` com o nome exato e zero corretiva EC aberta (HTTP 200, `total: 0`), e não 404. As quatro rotas (`/os`, `/os/por-setor`, `/cronograma`, `/calibracao`) e o histórico resolvem o setor pelo mesmo catálogo (OS no recorte + parque + cronograma no recorte).

Papéis assistenciais (`Chefia de Enfermagem` e `Solicitante assistencial`): o setor é o vínculo `bot_usuario_setor` → `bot_setor` (`resolverSetoresDoUsuario`). O parâmetro `setor` é ignorado. A coluna `bot_usuario.setor` é texto livre e pode divergir do vínculo: o vínculo manda. Sem vínculo, `/os?abertas=1` não usa esse texto e não devolve lista vazia. A resposta pede o cadastro:

```json
{ "ok": false, "status": "setor_nao_cadastrado", "message": "Cadastre o setor deste usuário para consultar." }
```

HTTP 200. A OS, o equipamento, o cronograma e a calibração casam o registro com o vínculo pelo código quando a linha traz `SetorCodigo`, `CodigoSetor` ou `CodigoDoSetor`, quando o texto do setor é o código, ou quando o código está no começo ou no fim, separado por hífen (`NOME - CÓDIGO` ou `CÓDIGO - NOME`, com espaços ao redor do hífen e travessão). Espaço simples não separa: o vínculo `2` casa `UNIDADE INTERNAÇÃO ALA 1 - 2` e o nome `UNIDADE INTERNAÇÃO ALA 1`, e não casa `UTI 2` nem `UNIDADE INTERNAÇÃO ALA 2`. O código vale numérico ou alfanumérico: `ENDOSCOPIA TERCEIRIZADA - 67` casa o vínculo `67` e não casa `670` nem `167`; `CENTRO CIRÚRGICO - 10A` casa `10A` e não casa `10AB`. O nome também casa depois de tirar esse código (`CENTRO CIRÚRGICO - 10A` = catálogo `CENTRO CIRÚRGICO`). Sem código, o nome passa por `normalizarChave` (sem acento, sem caixa, espaços colapsados). A cópia da OS só tem o texto `Setor`, e o smoke de 21/11 mostra o código sempre no fim (`NOME - CÓDIGO`). `ENDOSCOPIA` não é `ENDOSCOPIA TERCEIRIZADA`, e a substring da busca não inverte essa ordem — por isso o total ia a zero quando o filtro só comparava o nome. Código de outro setor não cai no nome: `CENTRO CIRÚRGICO AMBULATORIAL - 97` não casa o vínculo `10A`. `/usuario` mostra os nomes do vínculo; sem vínculo, o texto livre; senão `null`. Vários vínculos: `/os`, o equipamento e o cronograma reúnem todos; a calibração devolve `ambiguo` com esses nomes, porque o plano é de um setor só.

`Diretoria/Gestão` e `Manutenção` filtram qualquer setor. O vínculo não restringe. Os demais papéis (Compras), com vínculo, só veem o registro que casa o código ou o nome normalizado igual (já sem o código). A substring não entra nesse filtro: `Centro Cirúrgico` como busca textual ainda lista candidatos, mas o vínculo `10A` não traz `CENTRO CIRÚRGICO AMBULATORIAL - 97` nem `FARMÁCIA SATÉLITE CENTRO CIRÚRGICO - 17B`. Sem vínculo, o parâmetro escolhe qualquer setor.

## Rotas de leitura (só GET)

| Rota | Resposta |
| --- | --- |
| `GET /api/bot/v1/health` | `{ "ok": true }`. Só o Bearer |
| `GET /api/bot/v1/meta/freshness` | `fetchedAt` e `idadeSegundos` por recurso |
| `GET /api/bot/v1/os?abertas=1` | OS abertas do recorte. Filtros `setor`, `tag`, `equipamento`. `tag` usa a mesma chave da ficha: ignora hífen, espaço e zero à esquerda. `tipo=corretiva` fica só com a regra acima. `limit` ou `pageSize` (1 a 100), `offset` ou `cursor`. Traz `resumo` |
| `GET /api/bot/v1/os/{numero}` | Situação, histórico (só datas), etapa e tempos. Sem matrícula nem `solicitacao` para quem não é gestão ou manutenção |
| `GET /api/bot/v1/os/por-setor?abertas=1&tipo=corretiva` | Corretivas abertas da EC (a regra acima), agrupadas por setor e, dentro do setor, por etapa. Só Diretoria/Gestão e Manutenção. `setor` opcional para esses papéis. O setor é resolvido pelo catálogo amplo; sem OS aberta, HTTP 200 e `total: 0`. `limite` (padrão 20, teto 100) e `cursor` ou `pagina`. Devolve `total` e `proximoCursor` |
| `GET /api/bot/v1/os/historico?setor=&ano=` | Ranking das corretivas do setor no ano (padrão: ano corrente, relógio de Brasília). Traz TAG, nome/modelo, quantidade e data da última OS; bloco `semTag`; mau uso (mesma regra da Sala) e custo (`Custo` da OS, com aviso de que o valor na base é parcial). Recorte disponível desde 01/01/2025. Mesmo escopo e papéis das outras rotas de OS |
| `GET /api/bot/v1/equipamentos/{tag}` | Status, até 5 OS do recorte e última/próxima de preventiva, TSE e calibração. A TAG ignora hífen, espaço e zero à esquerda. Equipamento que só está no parque também entra. Tag ausente do parque, ou que só tem OS fora do recorte, é o mesmo 404 |
| `GET /api/bot/v1/cronograma?setor=` | Equipamentos do setor no parque e no cronograma, com última e próxima de preventiva, TSE e calibração. Também aceita `tag`. Quem é assistência usa o vínculo e pode omitir `setor` |
| `GET /api/bot/v1/calibracao?setor=&ano=YYYY` | Meses, quantidade e a lista de equipamentos com última e próxima. `ano` é opcional; vazio, vale o ano corrente |
| `GET /api/bot/v1/usuario` | Situação do telefone. Única rota que responde 200 para quem não está aprovado |

## Conversa (`POST`, só aqui)

O consumidor (o atendimento do WhatsApp, fora deste repositório) chama a triagem **antes** de enviar a mensagem ao modelo. Se mandar ao modelo primeiro, a triagem não economiza IA. Este serviço não escolhe nem chama o LLM.

| Rota | Resposta |
| --- | --- |
| `POST /api/bot/v1/conversa/triagem` | Corpo `{ "telefone", "pergunta" }`. Decisão `permitido`, `fora_escopo`, `limite`, `nao_cadastrado` ou `desativado`. Sem Bearer, 401. |
| `POST /api/bot/v1/conversa/{registroId}/resposta` | Corpo `{ "resposta", "respondidaEm", "tokensEntrada", "tokensSaida", "modelo" }`. Uma vez por registro do mesmo dia. A segunda chamada é 409. Id inexistente ou de outro dia (Brasília) é 404. Token que não é inteiro é 400. Com a flag desligada, 503 `desativado` e não grava. |

`permitido` devolve `registroId`, `setores` e `permissoes`. Bloqueio grava a pergunta já mascarada e devolve `registroId` e a mensagem padrão. `nao_cadastrado` não grava a pergunta (não há titular): só soma um contador, sem telefone e sem texto. Com a flag desligada, a triagem e o registro da resposta respondem 503 e não gravam.

Saudação ou "ajuda" sozinha devolve o menu fixo, com `permitido: false`, `bloqueio: "nenhum"` e `tipo: "menu"`. Não conta no limite. Recusa (`fora_escopo`, inclusive `bloqueio` `guardrail` e `permissao`) também não conta. Contam só as perguntas com decisão `permitido`. O limite sai do histórico gravado e sobrevive a restart e deploy.

Mensagens, sem variação:

- fora de escopo: "Posso ajudar só com informações dos equipamentos do seu setor: ordens de serviço, preventivas, calibração e segurança elétrica. Pode reformular a pergunta sobre um desses assuntos?"
- limite: "Você chegou ao limite de perguntas por agora (10 por hora e 30 por dia). Tente de novo mais tarde. Se for urgente, fale com a Engenharia Clínica."
- não cadastrado: "Este número não está cadastrado para consultas. Para pedir acesso, fale com a Engenharia Clínica."
- desativado: "O atendimento automático está indisponível no momento. Se for urgente, fale com a Engenharia Clínica."
- setor fora do cadastro: "Esse setor não está no seu cadastro." (`bloqueio: "permissao"`, decisão `fora_escopo`)

A lista de termos do guardrail fica em `lib/bot/conversa/termos-ec.ts`. Nomes de equipamento e termos de corretiva (parou, quebrou, defeito, chamado, conserto, manutenção) ficam em `lib/bot/conversa/termos-equipamento.ts` e casam por palavra inteira, sem acento e sem caixa. Não vão para variável de ambiente. OS só conta com número (`OS 1234`, `os 1234`, `O.S. 1234`, `OS nº 1234`) ou na frase "ordem de serviço". TAG e patrimônio só contam com código (`TAG 0045`, `HSJ-02932`). A palavra setor só conta junto do nome completo de um setor do catálogo; o nome sozinho, ou só o primeiro nome, não libera.

O histórico do admin é `GET /api/cadastros/bot-conversas` (sessão de administrador, não o Bearer do bot). Filtros `de`, `ate` (dia de Brasília), `setor`, `pessoa` (id ou nome) e `bloqueio`. Página em `pagina` e `limite` (1 a 100, padrão 20). Cada linha traz telefone mascarado, nome, setor do momento, hora da pergunta, pergunta, resposta, hora da resposta, tempo, tokens e bloqueio. Sem resposta em 10 minutos, o campo resposta é "sem resposta". Sem sessão, 401. Cookie que não é admin, 403. Abrir a lista grava auditoria sem o corpo. Revelar o número usa a rota já existente do cadastro, com a auditoria de sempre.

Telefone, CPF e e-mail no texto livre são mascarados antes de gravar (`[telefone]`, `[cpf]` e `mascararEmail`). O corpo não entra em log nem em `bot_auditoria`. Nenhum dado do histórico sai pelas rotas do bot.

A retenção apaga de fato as linhas mais antigas e grava a contagem na auditoria. "Excluir cadastro" apaga também as conversas da pessoa. O histórico entra no backup do SQLite. O prazo não alcança cópias antigas no B2: a cópia guarda o arquivo como estava no dia em que foi feita.

`indicadores/resumo` não entra: o resumo que já existe é o card de custo do parque, com valor em R$ na versão interna. Não dá para reaproveitar sem montar outro indicador.

`resumo` de `/os?abertas=1` é calculado no conjunto já filtrado (recorte, setor e `tipo`, se veio), antes da página. `corretivas` usa a mesma regra de `/os/por-setor`:

```json
{ "total": 2, "corretivas": 1, "porPrioridade": { "Alta": 1 }, "maisAntiga": { "numero": "1001", "abertura": "01/03/2026 10:00" }, "semTecnico": 1 }
```

Não há `vencidas`, prazo, limite nem SLA nesse bloco. `maisAntiga` é a abertura mais antiga, não um vencimento.

`/os/historico` agrega as corretivas do recorte do bot (oficinas de engenharia clínica, preventiva e calibração; corretiva = tudo que não é preventiva, calibração ou TSE) no setor e no ano. O ranking lista só equipamentos com TAG. As corretivas sem TAG vão no bloco `semTag`. `mauUso` reusa `lib/pbi/mau-uso.ts` (a regra da Sala) e informa o critério. `custo` soma o campo `Custo`: traz o total, quantas OS têm custo > 0 e o aviso de que a maioria vem R$ 0,00, sem desdobramento em peças, serviços ou compras. `recorte.disponivelDe` é `2025-01-01`; se o ano pedido for anterior a 2025 ou posterior ao ano corrente, `recorte.avisoAnoFora` explica. A cópia do cronograma que o bot lê é a do agendador, ano atual + o próximo (01/01 do ano corrente a 31/12 do ano seguinte), e não a janela do mês.

`/os/por-setor` devolve `setores[]` com `setor`, `quantidade` e `porEtapa[]`, mais `total` (OS do filtro, antes da página), `limite` e `proximoCursor` (`null` na última página). `quantidade` conta as OS daquela página no setor. Cada etapa tem `quantidade` e `os`. Cada OS traz `numero`, `equipamento`, `tag`, `solicitacao`, `etapa`, `manutencaoExterna`, `pendenciaCompra`, `abertura`, `dataAtendimento`, `tempoAteAtendimento` (`{ horas, dias }` inteiros, ou `null`), `diasNaEtapa`, `diasNaEtapaOrigem` e `textoEtapa`.

`setor` usa a mesma decisão das outras rotas (`decidirSetor`). Diretoria/Gestão e Manutenção podem filtrar qualquer setor da cópia. Os outros papéis continuam 403 `{ "ok": false }`, com ou sem `setor`. `limite` padrão 20, máximo 100. `cursor` é opaco; `pagina` começa em 1. Os dois juntos, ou limite fora da faixa, respondem 400.

`etapa` sai de `etapaOs` (`lib/ec/etapas.ts`): Sem 1º atendimento, Em atendimento, Aguarda peça/compra, Reparo externo, Contrato/assistência, Teste e devolução. As flags vêm de `montarOsDetalhe`.

`solicitacao` reutiliza `textoSolicitacaoOs` (`lib/ec/os-detalhe.ts`): o primeiro texto entre `ObservacaoDaRequisicao`, `Servico`, `Ocorrencia` e `ObservacaoDaOS`. Espaços colapsados. A máscara roda antes do corte de 280: o corte não parte `[cpf]`, `[telefone]` nem `[e-mail]`, e não termina no meio de uma sequência de dígitos. Só Diretoria/Gestão e Manutenção recebem o campo, na visão por setor e em `/os/{numero}`. Papel assistencial não recebe a chave.

A máscara, nesta ordem: e-mail `local@domínio` com ou sem TLD (`nome@intranet` inclusive); telefone com `+55` ou `55`, DDD entre parênteses, `DD NNNNN-NNNN`, `DD-NNNNN-NNNN`, `DD 9 NNNN-NNNN`, tronco `0DD` e número sem DDD. Sem DDD, só vira `[telefone]` o de 9 dígitos que começa em `9` (celular) ou o de 8 dígitos que começa em `2`–`5` (fixo). `horario 0800-1200` e `NS 1234-5678` ficam. O separador antes do número permanece (`tel 55…` fica `tel [telefone]`). Não há exceção de contexto: `OS 3333-4444` sai `OS [telefone]`. Onze dígitos contínuos com DDD válido (Anatel) e assinante começando em `9` saem `[telefone]`, mesmo quando o dígito verificador de CPF também fecha. Sem esse formato de celular, CPF com os dois dígitos verificadores válidos sai `[cpf]`. Dez dígitos contínuos com DDD válido e 3º dígito de 2 a 5 (fixo, ex. `1633334444`) saem `[telefone]`. CPF desenhado com separador (`NNN.NNN.NNN-NN`, `NNN NNN NNN NN`, `NNN.NNN.NNN.NN`, `NNNNNNNNN-NN`, `NNNNNNNNN.NN`) sai `[cpf]`.

**Ressalva para o DPO:** nome de paciente em texto livre não é detectável por essa máscara. O campo pode continuar com nome próprio. A máscara cobre CPF, telefone e e-mail, não anamnese.

`diasNaEtapa` é dia civil em America/Sao_Paulo. A origem, nesta ordem:

1. `pendencia` — `PendenciaAbertaEm` da listagem analítica (data em que a pendência aberta foi registrada). Não usa `PrazoDeEncerramentoPendencia`, que é prazo. `DataAberturaPendencia` existe na OS resumida, que esta API não lê.
2. `atendimento` — `DataDoAtendimento`, se não houver data de pendência.
3. `abertura` — se ainda não houve atendimento. `dataAtendimento` e `tempoAteAtendimento` vêm `null`.

`tempoAteAtendimento` é a duração da abertura até o primeiro atendimento, em horas e dias inteiros (o resto fica de fora). Não é SLA. `textoEtapa` é curto: `Aguarda peça/compra há 12 dias`, `Em atendimento há 1 dia`, `Sem 1º atendimento desde hoje`.

Quem está ativo recebe `situacao`, `podeResponder: true`, `primeiroNome`, `papel`, `setor` e `permissoes`. `setor` são os nomes do vínculo; sem vínculo, o texto livre da coluna; senão `null`. Na v1 o papel deixa de ser só rótulo nestas rotas: assistência fica no próprio setor; gestão e manutenção enxergam matrícula, solicitação e a visão por setor. Todo ativo recebe `os`, `equipamentos`, `calibracao` e `cronograma` na lista de permissões. `indicadores` não entra, porque essa rota não existe. Pendente, inativo e recusado recebem só `situacao`, `podeResponder: false` e `permissoes: []`. Fora do cadastro:

```json
{ "situacao": "nao_cadastrado", "podeResponder": false, "permissoes": [] }
```

A resposta não traz telefone, e-mail, motivo de recusa, id interno nem data.

Matrícula do técnico e do responsável (`matriculaTecnico`, `matriculaResponsavel`) só saem para Manutenção e Diretoria/Gestão. Nos outros papéis a chave não vem.

Exemplos:

```bash
curl -sS -H "Authorization: Bearer token-ficticio-zzteste-0123456789abcd" \
  -H "X-Bot-Telefone: +55 11 90000-0001" \
  "https://scope.aion.eng.br/api/bot/v1/usuario"

curl -sS -H "Authorization: Bearer token-ficticio-zzteste-0123456789abcd" \
  -H "X-Bot-Telefone: +55 11 90000-0001" \
  "https://scope.aion.eng.br/api/bot/v1/os?abertas=1&setor=Centro%20Cirurgico&limit=20"

curl -sS -H "Authorization: Bearer token-ficticio-zzteste-0123456789abcd" \
  -H "X-Bot-Telefone: +55 11 90000-0001" \
  "https://scope.aion.eng.br/api/bot/v1/os/por-setor?abertas=1&tipo=corretiva&setor=Centro%20Cirurgico&limite=20"

curl -sS -H "Authorization: Bearer token-ficticio-zzteste-0123456789abcd" \
  -H "X-Bot-Telefone: +55 11 90000-0001" \
  "https://scope.aion.eng.br/api/bot/v1/calibracao?setor=Centro%20Cirurgico&ano=2026"

curl -sS -H "Authorization: Bearer token-ficticio-zzteste-0123456789abcd" \
  -H "X-Bot-Telefone: +55 11 90000-0001" \
  "https://scope.aion.eng.br/api/bot/v1/cronograma?setor=Centro%20Cirurgico"

curl -sS -H "Authorization: Bearer token-ficticio-zzteste-0123456789abcd" \
  -H "X-Bot-Telefone: +55 11 90000-0001" \
  "https://scope.aion.eng.br/api/bot/v1/cronograma?tag=ZZ-02932"
```

No cronograma do bot, a ficha e a calibração usam a mesma classificação. O `TipoDeManutencao` manda quando reconhece TSE, calibração ou preventiva. Se o tipo vem vazio ou não classifica, TSE e calibração saem do nome do plano (`calibra`, `segurança elétrica`, `TSE`, sem acento e sem caixa). Só o que sobra é preventiva: `A - MANUTENÇÃO DE EQUIPAMENTOS` com plano genérico entra em preventiva. Tipo `Corretiva` não vira preventiva; se o plano não for TSE nem calibração, a linha fica de fora. A OS corretiva da listagem não muda: continua tudo que não é preventiva, TSE nem calibração pela regra da OS.

Perfil de setor, inclusive Diretoria/Gestão e Chefia, não recebe item vencido nem equipamento fora do cronograma. Vencido é `vencida: true`. Fora do cronograma é sem plano, ou sem próxima de preventiva, calibração e segurança elétrica. O filtro acontece na API, antes da lista, do total e da conta do mês. Só o papel Manutenção recebe o conjunto inteiro. Não há papel Gestão na lista padrão.

`/cronograma` devolve `equipamentos[]` com `tag`, `equipamento`, `setor`, `preventiva`, `tse` e `calibracao`. Cada uma tem `ultima`, `proxima`, `motivo` e `vencida`. `vencida` é `true` quando a próxima data já passou (no mês inteiro, se a próxima for só `MM/yyyy`). Próxima nula deixa `vencida` em `false`. A data sai `dd/MM/yyyy`, ou `MM/yyyy` quando a próxima é um mês projetado pela periodicidade. O código `ProximaRealizacao` de 9 dígitos (`2099…`) não é data: com periodicidade, a próxima é o mês projetado na janela do ano corrente e do seguinte; sem periodicidade, `proxima` fica `null` e `motivo` é `código de mês sem periodicidade`. O ano 2099 e o dia lido do código não aparecem. A lista junta o parque e o cronograma do setor, também o equipamento sem OS aberta. Teto de 500; `total` é o tamanho antes do corte. `proximaPreventiva` na ficha da TAG continua, com o mês dessa próxima (`yyyy-mm`), e fica `null` quando não há próxima.

`/calibracao` mantém `meses[]` (`mes`, `equipamentos` como quantidade) e acrescenta `equipamentos[]` com `tag`, `equipamento`, `ultima`, `proxima`, `motivo` e `vencida`. A tag sai como está na cópia. O total do mês usa a mesma classificação e a mesma próxima da lista: `proxima` nula não conta mês; mês contado tem data na lista. Sem periodicidade, a próxima do ano pedido ou do seguinte entra no mês dela (`2027-01` na visão de 2026).

Cada resposta de dado traz `fetchedAt` (ISO) e `idadeSegundos`, exceto o pedido de cadastro de setor, que não abre a cópia. Cópia com mais de 7 dias e atualização falha responde 503, com a data da cópia, e não devolve lista vazia no lugar do erro.

## Códigos

| Código | Quando |
| --- | --- |
| 200 | Consulta aceita. Calibração ou OS ambígua, a refinar, ou setor não cadastrado (`ok: false`) também. |
| 400 | Página inválida, `limit` ou `pageSize` acima de 100, `limite` da visão por setor fora de 1–100, `cursor` e `pagina` juntos, `abertas` diferente de 1, `tipo` diferente de `corretiva` em `/os` ou na visão por setor, setor ausente na calibração (fora da assistência), setor e tag ausentes no cronograma (fora da assistência) ou ano fora de 2000–2100. |
| 401 | Sem Bearer ou Bearer errado. Corpo só `{ "ok": false }`. |
| 403 | Nas rotas de dado: telefone ausente, mal formatado, fora do cadastro, pendente, inativo ou recusado. O corpo não diz o motivo. Em `/usuario`, só o telefone ausente ou mal formatado. Em `/os/por-setor`, também quem não é Diretoria/Gestão nem Manutenção. `/health` não usa este código por causa do telefone. |
| 404 | OS, tag ou setor não encontrado. A mensagem da OS e da tag é "Não encontrei.", também quando existem e estão fora do recorte ou do setor da assistência. A do setor é "setor não encontrado". |
| 405 | POST, PUT, PATCH e DELETE nas rotas de leitura, com Bearer válido. Cabeçalho `Allow: GET`. Em `/conversa/*`, GET, PUT, PATCH e DELETE com Bearer válido. Cabeçalho `Allow: POST`. |
| 409 | Segunda gravação da resposta no mesmo registro. |
| 429 | Limite técnico do token ou da pessoa (600/min). Cabeçalho `Retry-After` em segundos. O limite de perguntas (10/h e 30/dia) não usa este código: a triagem responde 200 com `decisao: "limite"`. |
| 503 | Token não configurado ("API desativada."), cópia ausente/vencida, ou triagem e registro da resposta com `AIONSCOPE_BOT_CONVERSA_ATIVA` desligada (`decisao: "desativado"`). |

Não saem valor em R$, endereço, CEP, anexo nem e-mail de cadastro. Texto livre de ocorrência não sai como campo próprio. `solicitacao`, quando sai, é o recorte mascarado acima. A auditoria guarda rota, hash da query, telefone mascarado, status e latência. Não guarda o corpo. Chamada sem Bearer ou com Bearer inválido (401, 405 de método sem token e 503 "API desativada.") não grava linha: só entra num contador em memória, com no máximo um log por minuto. POST, PUT, PATCH e DELETE sem Bearer nas rotas de leitura continuam 405 com `Allow: GET`, mas não gravam auditoria. Em `/conversa/*`, POST sem Bearer é 401 e não grava a pergunta.
