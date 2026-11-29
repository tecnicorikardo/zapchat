# Sincronização de mensagens e notificações push

O Firestore continua sendo a fonte principal das mensagens. O app chama `zapchat-gateway` depois da gravação no Firestore. A Edge Function valida o Firebase ID token, confirma que a conversa/mensagem existe no Firestore, grava uma cópia idempotente no Supabase e envia o push pelo FCM. A chave administrativa do Supabase nunca vai no APK.

## Preparar o app

Configure apenas os valores públicos no ambiente de build do Android (AI Studio Secrets ou `.env` local, que é ignorado pelo Git):

```properties
SUPABASE_URL=https://SEU_PROJECT_REF.supabase.co
SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Use a chave **Publishable** no app. Não use `service_role` nem uma chave `sb_secret_` no app.

## Preparar o Supabase

1. No SQL Editor do projeto, execute `migrations/202611280001_message_sync_and_push.sql` uma vez. Essa migração adiciona uma chave idempotente da mensagem Firestore e o estado de envio do push.
2. Em Settings → API Keys, crie as chaves novas **Publishable** e **Secret**. O runtime de Edge Functions recebe a Secret automaticamente; a função também aceita a variável legada `SUPABASE_SERVICE_ROLE_KEY` enquanto a migração de chaves não terminar.
3. Depois de atualizar todos os clientes que ainda usam chaves antigas, desative as chaves legadas. A captura enviada mostrou a chave antiga `service_role`; trate-a como exposta e revogue-a assim que os demais consumidores estiverem migrados.
4. Em Edge Functions → Secrets, adicione `FIREBASE_SERVICE_ACCOUNT_JSON` com o conteúdo integral do JSON de uma conta de serviço do Firebase. Não salve esse JSON no repositório nem no app.

## Preparar o Firebase Cloud Messaging

Crie uma conta de serviço no projeto Google Cloud `gen-lang-client-0740582324`, conceda a função **Firebase Cloud Messaging API Admin**, habilite a Cloud Messaging API e gere o JSON dessa conta para o Secret `FIREBASE_SERVICE_ACCOUNT_JSON`. A função usa o projeto Firebase fixado no código e valida cada ID token Firebase recebido.

## Publicar

Instale Firebase CLI não é necessário. Com Supabase CLI instalado e autenticado:

```powershell
supabase link --project-ref SEU_PROJECT_REF
supabase functions deploy zapchat-gateway --no-verify-jwt --project-ref SEU_PROJECT_REF
```

A configuração da função desativa a validação JWT do gateway Supabase porque o app envia Firebase ID tokens. A Edge Function valida assinatura, emissor, público e expiração desse token antes de qualquer operação.

## Validar

Compile um APK com os valores públicos acima, instale nos dois aparelhos e entre nas contas. Isso sincroniza os perfis e tokens FCM. Envie uma mensagem e confirme que uma linha aparece em `public.messages` e que o telefone destinatário recebe um push ao estar em segundo plano. Toque no push para abrir a conversa.
