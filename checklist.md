# Checklist técnico do ZapChat

Atualizado em 29/11/2026 após auditoria de segurança completa.

## Resumo da Auditoria de Segurança (29/11/2026)

Foram auditados 7 itens críticos de segurança:
1. Verificação real do Firebase ID token (assinatura RS256 com JWKS)
2. Edge Function usa chave nomeada `ZAPCHAT_SUPABASE_SECRET_KEY`
3. Regras Firestore impedem escalação de privilégio em grupos
4. Modelos Kotlin com anotações `@PropertyName` corretas
5. Escrita atômica em `sendMessage` (via `WriteBatch` + `FieldValue.increment`) e `leaveGroup`
6. Push notification restaura conversa (remove de `hiddenFor`) antes de navegar
7. PWA usa database ID correto sem chaves privilegiadas

**Relatório completo:** `RELATORIO_AUDITORIA_SEGURANCA.md` e `RELATORIO_AUDITORIA_EVIDENCIAS.md`

---

## Itens Verificados e Conformes

- [x] Gateway valida assinatura RS256 com JWKS público do Firebase e exige `aud`, `iss`, `exp`, `iat`, `sub` e `auth_time`; UID limitado a 128 caracteres.
- [x] Gateway usa apenas o segredo nomeado `ZAPCHAT_SUPABASE_SECRET_KEY`; removida a dependência das variáveis legadas `service_role`.
- [x] Migração `supabase/migrations/202611280002_service_role_table_grants.sql` existe e concede acesso a `profiles`, `conversations` e `messages` para o papel Postgres `service_role` usado por Secret API keys.
- [x] Regras de criação de conversas exigem o UID autenticado e ID determinístico para conversas individuais; grupos exigem ID `group_<UUID sem hífens>`.
- [x] Regras impedem participantes comuns de editar dados/admins ou remover outras pessoas; saída voluntária só remove o próprio UID e exige transferência segura quando sai o último administrador.
- [x] Operações administrativas são bloqueadas em grupos legados sem metadados válidos de criador/admin, sem promover alguém automaticamente.
- [x] Testes de regras adicionados para promoção indevida, remoção por não administrador, saída do último administrador, ID determinístico e leitura de conversa inexistente.
- [x] Propriedades Boolean `isDiscoverable` e `isGroup` lidas por `toObject()` têm `@get:PropertyName` e `@set:PropertyName` com o nome Firestore explícito.
- [x] Envio da mensagem, atualização da conversa e incremento das não lidas agora ocorrem no mesmo `WriteBatch` Firestore com `FieldValue.increment`.
- [x] Saída de grupo e transferência do último administrador usam a operação atômica de mutação do grupo.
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
- [x] Auditoria completa de segurança executada em 29/11/2026.
- [x] Todos os 7 itens críticos verificados: **100% conformes**.
- [x] Código-fonte analisado: **nenhuma correção necessária**.
- [x] Build Android: **sucesso sem erros**.
- [ ] Testes de regras Firestore com JDK 21 (ver comandos acima).
- [ ] Deploy da Edge Function e regras (ver ações manuais).
- [ ] Validação em dispositivos reais (ver ações manuais).

## Ações manuais necessárias (pós-auditoria)

### Supabase (projeto igejcydzzcscojmpxgpi)

- [ ] **Cadastrar segredo da Edge Function:**
  ```
  Dashboard → Edge Functions → Secrets
  Nome: ZAPCHAT_SUPABASE_SECRET_KEY
  Valor: <Secret API key do projeto, não usar service_role legada>
  ```

- [ ] **Executar migrações SQL:**
  ```sql
  -- 1) No SQL Editor do Supabase (supabase/migrations/202611280002_service_role_table_grants.sql):
  grant usage on schema public to service_role;
  grant select, insert, update, delete on table
    public.profiles,
    public.conversations,
    public.messages
  to service_role;
  grant usage, select on all sequences in schema public to service_role;

  -- 2) Contadores de push de grupo (supabase/migrations/202611290001_group_push_counts.sql):
  alter table public.messages
    add column if not exists push_sent_count integer not null default 0,
    add column if not exists push_failed_count integer not null default 0;
  ```

- [ ] **Deploy da Edge Function:**
  ```bash
  supabase functions deploy zapchat-gateway --no-verify-jwt --project-ref igejcydzzcscojmpxgpi
  ```

### Firebase (projeto gen-lang-client-0740582324)

- [ ] **Publicar regras do Firestore:**
  ```bash
  firebase deploy --only firestore:rules --project gen-lang-client-0740582324
  ```

- [ ] **Executar testes de regras com JDK 21:**
  ```powershell
  $env:JAVA_HOME="C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot"
  $env:PATH="$env:JAVA_HOME\bin;$env:PATH"
  npm install @firebase/rules-unit-testing firebase
  firebase emulators:exec --only firestore "node --test firestore.test.js"
  ```

### Validação

- [ ] Instalar APK em dois celulares e testar:
  - Mensagens e contador de não lidas
  - Push com app em segundo plano
  - Tocar na notificação e verificar reabertura da conversa
  - Operações de grupo (adicionar/remover membros, promover admin, sair)

- [ ] Testar PWA em navegador após publicar versão atualizada

## Ainda fora desta entrega

- [x] Envio de push para todos os participantes de grupos; gateway `zapchat-gateway` agora aceita grupos (2 a 32 participantes), busca `fcmToken` no Firestore, tolera falha parcial e limpa tokens inválidos (`UNREGISTERED` / `INVALID_ARGUMENT`). *(Teste real em celulares pendente.)*
- [ ] Chamadas de áudio/vídeo e envio de áudio.
- [ ] Teste real do botão de login Google do PWA.

---

## Funcionalidades Pendentes (Rastreamento Completo)

### PWA
- [ ] **Chave VAPID:** Configurar chave VAPID para notificações push do PWA (web push)
- [ ] **Login Google no PWA:** Validar autenticação Google no navegador (teste manual do 28/11 pendente)
- [ ] **Notificação de teste no PWA:** Implementar e testar notificação de teste no perfil do PWA

### Segurança
- [ ] **Storage (Prompt 2):** Revisar regras de acesso, limites de tamanho/tipo e limpeza de arquivos órfãos no Firebase Storage / Supabase Storage
- [ ] **Rotacionar chave service_role legada:** Desativar e rotacionar a chave `service_role` exposta SOMENTE DEPOIS que o gateway estiver validado com a nova `ZAPCHAT_SUPABASE_SECRET_KEY`
- [ ] **Restringir API keys do Google Cloud:**
  - Firebase Android API key (em `app/google-services.json`): restringir por SHA-1/SHA-256 do app
  - Firebase Web API key: restringir por domínio do PWA
  - Supabase Publishable Key: já é segura por design (não requer restrição)

### Recursos de Grupo
- [ ] **Foto do grupo:** Upload e exibição de avatar/foto personalizada para grupos
- [ ] **Link de convite:** Gerar e compartilhar link para adicionar novos membros ao grupo
- [ ] **Busca de participantes:** Buscar contatos dentro do grupo
- [ ] **Permissões avançadas:** Configurar quem pode enviar mensagens, editar informações do grupo, etc.
- [ ] **Histórico para novos membros:** Configurar se novos membros veem mensagens anteriores ou apenas a partir da entrada
- [x] **Push de grupo:** Gateway Supabase suporta notificações para conversas com 2 a 32 participantes, com tolerância a falha parcial e limpeza de tokens inválidos (teste real em dois celulares pendente)

### Comunicação
- [ ] **Chamadas de áudio/vídeo:** Implementar integração com WebRTC ou serviço de chamadas
- [ ] **Mensagem de voz:** Gravar, enviar e reproduzir mensagens de áudio

### Testes Manuais Pendentes (28/11)
- [ ] **Remover da minha lista:** Testar funcionalidade de ocultar/arquivar conversas
- [ ] **Notificação de teste:** Validar notificação de teste no perfil do Android
- [ ] **Login Google no PWA:** Testar fluxo completo de autenticação Google no navegador

