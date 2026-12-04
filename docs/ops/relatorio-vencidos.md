# Relatório semanal de manutenções vencidas

Toda terça, das 09:00 às 09:59 em `America/Sao_Paulo`, o mesmo agendador da cópia GlobalThings (`lib/pbi/scheduler.ts`) monta o relatório e envia pelo WhatsApp. O tick é de um minuto. A chave do slot é a data daquela terça. Um envio já concluído não se repete. Dentro da mesma janela, um slot em `erro` ou uma reserva órfã (`reservado` sem atualização há 2 minutos) tenta de novo, até 3 tentativas gravadas em `tentativas`. Reserva recente de outra instância não é refeita.

`PBI_SCHEDULER=off` não sobe o agendador, então o relatório também não roda.

## Variáveis

| Variável | Uso |
| --- | --- |
| `RELATORIO_VENCIDOS_ATIVO` | Só a string exata `true` envia. Ausente, `false`, `TRUE`, `1`, ` true` e `yes` não enviam e não gravam auditoria. |
| `RELATORIO_VENCIDOS_DESTINO` | Único destino: celular do Brasil, `55` + DDD válido + `9` + 8 dígitos. Outro número, fixo ou texto inválido: não envia e a auditoria guarda só o motivo, sem o número. |
| `AIONSCOPE_WHATSAPP_URL` | POST da Cloud API. Ex.: `https://graph.facebook.com/v21.0/PHONE_NUMBER_ID/messages`. Sem id real no git. |
| `AIONSCOPE_WHATSAPP_TOKEN` | Bearer. Só no ambiente. |
| `RELATORIO_VENCIDOS_MODELO` | Nome do modelo aprovado na Meta. Preenchido: envia o modelo primeiro (com o resumo) e depois as partes em texto. Vazio: só texto, como antes. |
| `RELATORIO_VENCIDOS_MODELO_IDIOMA` | Idioma do modelo. Padrão `pt_BR`. |

Não há número de bot, token nem telefone real no código.

## Dados

A lista sai da cópia do cronograma e do parque (`pbi_cache`), a mesma fonte de `GET /api/bot/v1/cronograma`. Não usa OS. Entram preventiva, TSE (segurança elétrica) e calibração com `vencida=true`, de todos os setores do recorte. Equipamento ativo sem plano, ou com plano sem próxima data, vai no bloco fora do cronograma.

Equipamento inativo fica de fora do relatório: `Status` preenchido com algo diferente de `ATIVO`, ou `DataDeInativação` já passada. `Status` vazio conta como ativo. A API do cronograma do bot continua listando esses equipamentos; a exclusão vale só para este relatório.

## Prévia

`GET /api/cadastros/relatorio-vencidos/previa` exige a sessão de administrador. Antes de montar o texto, lê o estado do slot (`ausente`, `reservado`, `enviado`, `erro` ou `fora_de_horario`) e o devolve junto. Não envia, não grava auditoria e não altera o slot. Outros métodos respondem 405.

## Auditoria

A tabela `relatorio_vencidos_envio` (migration 023) guarda slot, data, `partes` (quantas partes desta tentativa foram enviadas, não o total planejado), `tentativas`, status (`reservado`, `enviado`, `erro`) e o telefone mascarado (`***-****-1234`). Não há coluna para o número completo. A migration 022 continua reservada à conversa do bot. `lib/bot/whatsapp/enviar.ts` é o POST usado por este relatório; as rotas do bot não enviam mensagem.

## Modelo (mensagens proativas)

A Meta só aceita mensagem livre da empresa dentro de 24h depois da última mensagem do destinatário. Fora disso, é preciso um modelo aprovado. Com `RELATORIO_VENCIDOS_MODELO`, o relatório manda o modelo primeiro e depois tenta as partes em texto. Se o texto for recusado, o slot fica `enviado` com o motivo `texto recusado após o modelo: ...` na coluna `erro`, e não há nova tentativa. Se o modelo falhar, o slot fica `erro` e vale a regra de até 3 tentativas. Detalhes e o texto sugerido do modelo: `docs/ops/whatsapp-cloud-direto.md`.
