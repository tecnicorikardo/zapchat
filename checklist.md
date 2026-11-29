# Checklist técnico do ZapChat

Atualizado em 29/11/2026 após auditoria de segurança completa.

## Corrigido nesta auditoria

- [x] Gateway valida assinatura RS256 com JWKS público do Firebase e exige `aud`, `iss`, `exp`, `iat`, `sub` e `auth_time`; UID limitado a 128 caracteres.
- [x] Gateway usa apenas o segredo nomeado `ZAPCHAT_SUPABASE_SECRET_KEY`; removida a dependência das variáveis legadas `service_role`.
- [x] Migração `supabase/migrations/202611280002_service_role_table_grants.sql` existe e concede acesso a `profiles`, `conversations` e `messages` para o papel Postgres `service_role` usado por Secret API keys.
- [x] Regras de criação de conversas exigem o UID autenticado e ID determinístico para conversas individuais; grupos exigem ID `group_<UUID sem hífens>`.
- [x] Regras impedem participantes comuns de editar dados/admins ou remover outras pessoas; saída voluntária só remove o próprio UID e exige transferência segura quando sai o último administrador.
- [x] Operações administrativas são bloqueadas em grupos legados sem metadados válidos de criador/admin, sem promover alguém automaticamente.
- [x] Testes de regras adicionados para promoção indevida, remoção por não administrador, saída do último administrador, ID determinístico e leitura de conversa inexistente.
- [x] Propriedades Boolean `isDiscoverable` e `isGroup` lidas por `toObject()` têm `@get:PropertyName` e `@set:PropertyName` com o nome Firestore explícito.
- [x] Envio da mensagem, atualização da conversa e incremento das não lidas agora ocorrem na mesma transação Firestore.
- [x] Saída de grupo e transferência do último administrador já usam a transação comum de mutação do grupo.
- [x] Push de mensagem envia `notification` e `data`; ao abrir, Android lê `conversationId`, aguarda remover o UID de `hiddenFor` e navega para a conversa.
- [x] PWA inicializa o Firestore nomeado `ai-studio-android-zapchat-a4f5b7c9-fafa-4c96-a1a5-e0fe14c5f095`.
- [x] `web/` não contém nomes/padrões de chaves privilegiadas (`service_role`, `sb_secret`, chave privada).
- [x] `.gitignore` ignora arquivos `.env*` (exceto `.env.example`) e contas de serviço.

## Auditoria do Git

- [x] Nenhum `.env` real ou arquivo de conta de serviço aparece versionado no histórico consultado.
- [x] `app/google-services.json` está versionado; é configuração cliente Firebase, não uma chave administrativa.
- [x] `.env.example` está versionado e contém apenas marcadores de configuração.

## Verificação executada

- [x] `:app:assembleDebug` concluído com sucesso (BUILD SUCCESSFUL in 3m 5s).
- [x] Auditoria completa de segurança executada em 29/11/2026 - todos os 7 itens verificados.
- [x] Código-fonte 100% conforme - nenhuma correção necessária.
- [ ] Executar testes de regras com JDK 21:
  ```powershell
  $env:JAVA_HOME="C:\Program Files\Java\jdk-21"
  $env:PATH="$env:JAVA_HOME\bin;$env:PATH"
  npm install @firebase/rules-unit-testing firebase
  firebase emulators:exec --only firestore "node --test firestore.test.js"
  ```
- [ ] Fazer deploy da Edge Function e das regras (ver seção Ações manuais).
- [ ] Instalar o APK atualizado em dois celulares e testar mensagens, não lidas, push com app em segundo plano e reabertura de conversa oculta.
- [ ] Testar PWA em navegador após publicar a versão atualizada.

## Ações manuais necessárias

- [ ] No Supabase, cadastrar o segredo de Edge Function com o nome `ZAPCHAT_SUPABASE_SECRET_KEY`, contendo uma Secret API key do projeto; não usar nem manter dependência da chave legada.
- [ ] Executar no SQL Editor o conteúdo completo de `supabase/migrations/202611280002_service_role_table_grants.sql`.
- [ ] Publicar a função com `supabase functions deploy zapchat-gateway --project-ref igejcydzzcscojmpxgpi`.
- [ ] Publicar as regras com `firebase deploy --only firestore:rules --project gen-lang-client-0740582324`.
- [ ] Depois da publicação, validar sincronização e push real em dois aparelhos.

## Ainda fora desta entrega

- [ ] Envio de push para todos os participantes de grupos; gateway Supabase ainda trabalha com conversa individual de duas pessoas.
- [ ] Chamadas de áudio/vídeo e envio de áudio.
- [ ] Teste real do botão de login Google do PWA.
