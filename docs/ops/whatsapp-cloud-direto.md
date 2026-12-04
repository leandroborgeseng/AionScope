# WhatsApp Cloud API direto (Meta) — webhook de entrada e modelo do relatório

Branch `factory/whatsapp-cloud-direto`. Sem merge e sem deploy até o OK do Leandro.
Tudo começa desligado: o webhook só responde com `AIONSCOPE_WHATSAPP_WEBHOOK_ATIVO=true`, e o relatório só usa modelo se `RELATORIO_VENCIDOS_MODELO` estiver preenchido.

## O que entrou

1. **Webhook de entrada** `GET|POST /api/whatsapp/webhook` (`app/api/whatsapp/webhook/route.ts`, lógica em `lib/bot/whatsapp/webhook.ts`).
   - Fora de `/api/bot/v1` de propósito: a API do bot continua só leitura, com POST só em `/conversa`. A rota exata `/api/whatsapp/webhook` entra na lista pública do middleware (sem sessão do painel). A proteção do POST é a assinatura da Meta.
   - **GET** de verificação: com `hub.mode=subscribe` e `hub.verify_token` igual a `AIONSCOPE_WHATSAPP_VERIFY_TOKEN`, devolve `hub.challenge` em texto puro (200). Senão, 403.
   - **POST**: confere `X-Hub-Signature-256` = `sha256=` + HMAC-SHA256 do **corpo cru** com `AIONSCOPE_WHATSAPP_APP_SECRET`, em tempo constante. Assinatura ausente ou inválida: 401. Corpo acima de 1 MB: 413.
   - Responde 200 logo depois de validar e processa em seguida (`after` do Next).
   - **Idempotente pelo wamid**: migration `025_whatsapp_webhook` cria `whatsapp_webhook_mensagem (wamid, recebido_em)`. Reentrega da Meta não tria nem responde de novo. A tabela não guarda telefone nem texto.
   - Ignora `statuses` (entregue/lido), ecos (`smb_message_echoes`) e mensagens que não são `text`.
   - Mensagem de texto vai para a **mesma triagem da fase 2** (`triar`), com o número do remetente como telefone, igual ao `/conversa`. Valem `AIONSCOPE_BOT_CONVERSA_ATIVA`, os limites por pessoa (10/h, 30/dia por padrão), a cota técnica por pessoa e a retenção (limpeza diária).
   - Responde por `enviarTextoWhatsApp` quando a triagem tem mensagem pronta: menu, fora de escopo, setor fora do cadastro, limite, não cadastrado, e desativado (conversa desligada). A pessoa acabou de escrever, então está dentro da janela de 24h e texto livre é permitido.
   - **`permitido` com a IA ligada** (`AIONSCOPE_BOT_IA_ATIVA=true`): o Grok (API da xAI) escolhe uma ferramenta estruturada, a ferramenta roda com o recorte de setor da pessoa, o Grok redige a resposta e o webhook envia pelo WhatsApp. A resposta é gravada pela mesma lógica de `POST /api/bot/v1/conversa/{registroId}/resposta`. Com a IA desligada, `permitido` fica registrado sem resposta, como antes.
2. **Envio por modelo** `enviarModeloWhatsApp(destino, nomeModelo, idioma, parametros)` em `lib/bot/whatsapp/enviar.ts` (`type: template`).
3. **Relatório semanal**: com `RELATORIO_VENCIDOS_MODELO` preenchido, manda primeiro o modelo com um parâmetro de resumo (ex.: `3 manutenções vencidas — semana de 01/12`) e depois as partes em texto.
   - Se o texto for recusado depois do modelo (fora da janela de 24h), o slot fica `enviado` com o motivo em `erro` (`texto recusado após o modelo: ...`). Não tenta de novo.
   - Se o modelo falhar, o slot fica `erro` e segue a regra atual (até 3 tentativas na janela).
   - Sem modelo, o comportamento é o de antes (só texto).

## Variáveis novas

| Variável | Uso |
| --- | --- |
| `AIONSCOPE_WHATSAPP_WEBHOOK_ATIVO` | Só `true` liga o webhook. Ausente ou outro valor: GET e POST respondem 404. |
| `AIONSCOPE_WHATSAPP_VERIFY_TOKEN` | Segredo escolhido por nós; o mesmo valor vai no painel da Meta na verificação do webhook. |
| `AIONSCOPE_WHATSAPP_APP_SECRET` | App secret do app da Meta. Valida a assinatura do POST. |
| `RELATORIO_VENCIDOS_MODELO` | Nome do modelo aprovado na Meta. Vazio: só texto. |
| `RELATORIO_VENCIDOS_MODELO_IDIOMA` | Idioma do modelo. Padrão `pt_BR`. |

Já existentes e usadas pelo envio: `AIONSCOPE_WHATSAPP_URL` (ex.: `https://graph.facebook.com/v21.0/<PHONE_NUMBER_ID>/messages`) e `AIONSCOPE_WHATSAPP_TOKEN` (token permanente do system user).

## Texto sugerido do modelo (cadastrar na Meta)

- **Nome:** `relatorio_vencidos_semanal`
- **Categoria:** UTILITY
- **Idioma:** Português (BR) — `pt_BR`
- **Corpo (1 variável):**

```
Bom dia. Relatório semanal da Engenharia Clínica: {{1}}.
```

Exemplo preenchido: "Bom dia. Relatório semanal da Engenharia Clínica: 3 manutenções vencidas — semana de 01/12."

Regras da Meta para o corpo: a variável não pode ficar no começo nem no fim do texto, e o texto não pode ter quebras de linha ou tabulação dentro do parâmetro (o nosso resumo é de uma linha).

## Passo a passo na Meta

1. **App**: em https://developers.facebook.com, criar (ou usar) um app do tipo **Business** ligado ao portfólio empresarial da Aion e adicionar o produto **WhatsApp**.
2. **Número**: em WhatsApp > Configuração da API, usar o número do bot (ou cadastrar e verificar um número novo). Anotar o **Phone number ID** e o **WhatsApp Business Account ID**.
3. **Token permanente**: no Business Manager (Configurações do negócio > Usuários > Usuários do sistema), criar um system user, dar acesso ao app e à conta do WhatsApp, e gerar token com `whatsapp_business_messaging` e `whatsapp_business_management`, sem expiração.
4. **App secret**: em Configurações do app > Básico, copiar a **Chave secreta do app**.
5. **Webhook**: em WhatsApp > Configuração, seção Webhook:
   - URL de callback: `https://scope.aion.eng.br/api/whatsapp/webhook`
   - Verificar token: o mesmo valor de `AIONSCOPE_WHATSAPP_VERIFY_TOKEN`
   - Clicar em Verificar e salvar (a flag `AIONSCOPE_WHATSAPP_WEBHOOK_ATIVO` precisa estar `true` antes).
   - Em Campos do webhook, **assinar o campo `messages`**.
6. **Modelo**: em WhatsApp Manager > Modelos de mensagem, criar o modelo acima e esperar a aprovação.
7. **Coolify** (com OK do Leandro): gravar `AIONSCOPE_WHATSAPP_URL` (com o Phone number ID), `AIONSCOPE_WHATSAPP_TOKEN`, `AIONSCOPE_WHATSAPP_APP_SECRET`, `AIONSCOPE_WHATSAPP_VERIFY_TOKEN`, `RELATORIO_VENCIDOS_DESTINO`, e então `AIONSCOPE_WHATSAPP_WEBHOOK_ATIVO=true` e `RELATORIO_VENCIDOS_MODELO=relatorio_vencidos_semanal`.

Segredos só pelo ambiente do Coolify ou cartão seguro. Nunca no chat nem no git.

## IA para perguntas liberadas (Grok via API da xAI)

Decisão do Leandro (t523): ligar uma IA para responder as perguntas válidas com os dados do AionScope. Provedor: **xAI (Grok)**, API compatível com OpenAI, `POST https://api.x.ai/v1/chat/completions` com `tools` (function calling).

### Fluxo
1. A triagem da fase 2 decide. Só `permitido` segue para a IA. As outras decisões (menu, fora de escopo, limite, não cadastrado) respondem a mensagem padrão, sem IA.
2. 1ª chamada: o modelo recebe a pergunta **mascarada** e a lista de ferramentas. Ele escolhe uma ou nenhuma.
3. A ferramenta roda no servidor com o `usuarioId` da pessoa identificada, chamando as mesmas funções da API do bot v1. O recorte de setor e papel é o mesmo.
4. O resultado é limpo: saem solicitante, técnico, responsável e matrículas; CPF, telefone e e-mail são mascarados; listas longas são cortadas.
5. 2ª chamada: o modelo redige em português, curto, só com esses dados.
6. A resposta é gravada no registro da conversa (resposta, horário, tokens, modelo) e enviada por `enviarTextoWhatsApp`.

Ferramentas: `consultar_os` (número), `listar_os_abertas` (setor, TAG, corretiva), `consultar_equipamento` (TAG), `consultar_cronograma` (setor ou TAG), `consultar_calibracao` (setor, ano), `consultar_historico_corretivas` (setor, ano). Não há SQL livre. Parâmetro desconhecido, número não numérico ou ano fora de 2000–2100 é recusado antes da consulta.

### Falhas
Sem `XAI_API_KEY`, timeout (30 s para as duas chamadas juntas), erro HTTP, rede ou resposta vazia: o usuário recebe "Sua pergunta foi registrada e alguém da equipe da Engenharia Clínica vai responder." A pergunta continua registrada, e a resposta gravada leva `modelo = fallback`.
Se o modelo não escolher ferramenta, a resposta é "Não encontrei essa informação nos dados do AionScope. Sua pergunta ficou registrada para a equipe da Engenharia Clínica."

### Variáveis
| Variável | Uso |
| --- | --- |
| `AIONSCOPE_BOT_IA_ATIVA` | Só `true` liga a IA. Desligada: `permitido` fica sem resposta automática. |
| `XAI_API_KEY` | Chave da API da xAI. Segredo, só no ambiente (Coolify, com OK do Leandro). Nunca no chat nem no git. |
| `AIONSCOPE_BOT_IA_MODELO` | Modelo. Padrão `grok-4.20-0309-non-reasoning` (modelo leve da conta xAI, listado em GET `/v1/models`). Valor inválido cai no padrão. A 2ª chamada (redação) usa `max_tokens=600`. |

Limites: a mensagem já passou pela cota técnica por pessoa e pelos limites por pessoa da triagem (10/h, 30/dia). A IA não soma outra contagem; cada pergunta liberada gera até 2 chamadas ao modelo.

Observação: a doc da xAI marca o Chat Completions como legado e recomenda a Responses API. O endpoint `/v1/chat/completions` continua listado e aceita `tools`. Se a xAI desligar o endpoint, a troca é só no cliente `lib/bot/ia/xai.ts`.

## Limitações conhecidas

- **Nome em texto livre (B-2).** A pergunta vai ao modelo já mascarada para CPF, telefone e e-mail. Nomes de pessoas só são removidos quando aparecem em campos estruturados (solicitante, técnico, responsável, matrículas). Um nome dito no texto da pergunta ("meu nome é Maria Silva…") chega ao modelo como está.
- **Texto recusado depois do modelo do relatório (B-3).** Com `RELATORIO_VENCIDOS_MODELO`, se o texto livre for recusado depois do template (fora da janela de 24h), o slot fica `enviado` com o motivo na auditoria e não há nova tentativa. É intencional: o aviso pelo modelo já saiu; repetir poderia mandar o template de novo.

