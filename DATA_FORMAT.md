# Formato dos arquivos locais

## confirmed_donations.jsonl

Uma linha JSON por contribuição confirmada:

```json
{
  "donation_id": "uuid",
  "provider_payment_id": "cs_test_example",
  "method": "pix",
  "program": "edital-projetos",
  "program_label": "Edital de projetos",
  "amount_cents": 10000,
  "currency": "BRL",
  "donor_name": "Nome",
  "donor_email": "email@exemplo.com",
  "donor_cpf": "00000000000",
  "communication_opt_in": true,
  "created_at": "2026-10-02T12:00:00+00:00",
  "confirmed_at": "2026-10-02T12:01:30+00:00"
}
```

O campo histórico `donor_cpf` guarda o CPF ou CNPJ normalizado, sem pontuação. Letras de CNPJs alfanuméricos são gravadas em maiúsculas.

## payment_confirmations.jsonl

Usado para idempotência e recuperação. Não contém o questionário:

```json
{
  "donation_id": "uuid",
  "provider_payment_id": "cs_test_example",
  "status_token_hash": "sha256...",
  "method": "pix",
  "program": "edital-projetos",
  "amount_cents": 10000,
  "confirmed_at": "2026-10-02T12:01:30+00:00",
  "provider_event_id": "evt_123"
}
```

Para contribuições mensais, `provider_payment_id` é o ID `in_...` da primeira fatura paga e o registro inclui `provider_subscription_id` (`sub_...`). Registros antigos sem esse campo continuam válidos. O `donation_id` identifica a contribuição/assinatura e permite recuperar o questionário após o primeiro pagamento.

## recurring_payments.jsonl

Uma linha por fatura mensal efetivamente paga, com os mesmos campos de `PaymentConfirmation`, incluindo `provider_subscription_id`. A chave de idempotência é `provider_payment_id` (ID da fatura), não o `donation_id`. Duas faturas diferentes da mesma contribuição produzem duas entradas; reenviar a mesma fatura não produz outra entrada, mesmo após reinício.

Este arquivo não contém nome, e-mail ou CPF. Cada linha referencia o cadastro confirmado pelo `donation_id`; os dados do doador permanecem em `confirmed_donations.jsonl` uma única vez. Falhas de cobrança e cancelamentos não geram entradas pagas. `confirmed_at` registra o momento em que a aplicação processou a confirmação, e não a data de emissão da fatura.

## thank_you_outbox.jsonl e thank_you_sent.jsonl

A fila de agradecimentos contém somente `donation_id` e `provider_payment_id`. É criada após um pagamento confirmado, quando `EMAIL_ENABLED=true`, e deduplicada por cobrança/fatura. Nome, destinatário e conteúdo do email são obtidos do cadastro confirmado apenas no momento do envio; esses dados e CPF não são copiados para a fila.

O registro de envios contém os mesmos identificadores e `sent_at` (UTC), indicando aceitação pelo SMTP. Não é um comprovante de leitura ou de entrega na caixa de entrada. O worker envia apenas jobs vinculados a uma confirmação de pagamento e a um doador confirmado. Esses dois arquivos devem permanecer restritos, fora do frontend, e não ser versionados.

## Firestore em produção

As coleções usam prefixo `fundo_` no banco `(default)`. IDs são SHA-256 dos identificadores de contribuição/pagamento. Confirmações, faturas, cadastro e marcadores enviados mantêm os campos dos JSONL; arquivos são apenas o modo local.

- `fundo_pending`: intenção sem `donor`, com `expires_at_epoch` e timestamp `expires_at` para TTL. Sem nome/email/CPF.
- `fundo_intents`: chave opaca, referência, token de consulta, valor/método/programa, horário e resposta Stripe para idempotência. Sem questionário; acesso exclusivamente server-side. Não expira automaticamente para evitar reutilização silenciosa da tentativa.
- `fundo_payment_confirmations`, `fundo_recurring_payments`, `fundo_confirmed_donations`: confirmações e cadastro descritos acima. Cadastro criado em transação somente após confirmação autenticada.
- `fundo_thank_you_outbox`: IDs, `state` (`pending`/`sent`), `next_attempt_at` (epoch), `attempts` e `lease`. Sem destinatário ou CPF. Reserva de cinco minutos; conclusão e marcador enviado gravados juntos.
- `fundo_thank_you_sent`: IDs e `sent_at`, sem PII.
- `fundo_rate_limits`: contador global por minuto e timestamp `expires_at`; sem IP.

Confirmação, fatura e primeiro pedido de envio são transacionais, assim como aquisição de email e finalização. Regras Firebase bloqueiam clientes; o SDK Python usa IAM. Migração, índices, TTL e retenção estão em [DEPLOYMENT.md](DEPLOYMENT.md).

O registro confirmado pode incluir os dados opcionais de formação `engineering_course`, `graduation_year` (ano com quatro dígitos) e `graduation_institution`. O campo `anonymous` indica que o nome do doador não deve ser divulgado publicamente. O cadastro interno continua identificado. Registros antigos sem esses campos continuam válidos. Doações únicas por boleto usam `method: "boleto"`. O destino `desenvolvimento-insercao-profissional` é oferecido no formulário e os destinos históricos `mentoria` e `masterclasses-alumni` continuam legíveis.

O valor histórico `pix_automatico` continua legível em registros existentes, mas não é aceito em novas intenções. Os nomes persistidos `provider_payment_id`, `provider_event_id` e `provider_subscription_id` foram preservados para evitar migração de dados.
