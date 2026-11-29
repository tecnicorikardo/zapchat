# Checklist de diagnóstico — busca de usuários

Última atualização: 28/11/2026

## Resumo atual — 28/11/2026

### Feito no código pelo Codex

- [x] Busca de usuários corrigida e confirmada pelo usuário: Ricardo apareceu para Evelyn pelo username e pelo nome completo.
- [x] Abertura de conversa corrigida para permitir a leitura inicial do documento determinístico; conversa e mensagem foram confirmadas funcionando anteriormente.
- [x] Login Google incluído no PWA e domínio `zapchatzap.web.app` orientado para autorização no Firebase.
- [x] PWA publicado em `https://zapchatzap.web.app`.
- [x] Recursos Android de conversa: anexos de foto/documento, push de teste, remoção local de conversa, correção do nome “Você”, resposta a mensagens e fundos predefinidos.
- [x] Criação de grupos com contatos salvos; o app grava a conversa como grupo e calcula não lidas para os participantes.
- [x] Informações do grupo adicionadas: lista e contagem de participantes, nomes, fotos e status de administrador; editar nome/descrição, adicionar contatos, promover/remover administradores, remover participantes e sair.
- [x] Ao sair o último administrador, o app transfere a administração para outro participante.
- [x] Regras Firestore para grupos, administração, respostas e fundos publicadas no banco nomeado `ai-studio-android-zapchat-a4f5b7c9-fafa-4c96-a1a5-e0fe14c5f095`.
- [x] APK de debug compilado após essas mudanças: `app/build/outputs/apk/debug/app-debug.apk`.

### Feito pelo Ricardo / confirmado por ele

- [x] Publicou regras do Firestore em etapas anteriores e confirmou a busca por username e nome completo.
- [x] Testou o fluxo de criação de grupo; confirmou que o grupo foi criado.
- [x] Reportou que a versão testada ainda não mostrava os participantes; a tela de informações foi implementada depois desse relato.
- [ ] Ainda não confirmou a instalação/teste do APK mais recente com a tela de informações do grupo.

### Falta implementar

- [ ] Chamadas de áudio e vídeo (WebRTC, sinalização, recebimento/encerramento e conectividade entre redes).
- [ ] Envio de mensagem de voz.
- [ ] Push de mensagens de grupo para todos os membros: a Edge Function Supabase ainda valida conversas com exatamente dois participantes e envia para um único destinatário.
- [ ] Recursos de grupo ainda não incluídos: foto do grupo, link de convite/entrada, busca de participantes, preferências de quem pode enviar mensagens/editar informações e histórico de mensagens para novos membros.

### Falta testar

- [ ] Instalar o APK mais recente em pelo menos dois celulares.
- [ ] Abrir as informações do grupo e confirmar que todos os nomes/fotos selecionados aparecem.
- [ ] Editar nome/descrição e confirmar a sincronização em outro celular.
- [ ] Adicionar um contato salvo, promover e remover administrador, remover participante e confirmar que as permissões são aplicadas.
- [ ] Sair como administrador e confirmar a transferência; testar também saída de participante comum.
- [ ] Enviar respostas e alterar fundo nos dois aparelhos; confirmar que ambos veem a mesma resposta e cor.
- [ ] Enviar mensagens no grupo e validar recebimento/push em todos os membros.
- [ ] Testar notificações push reais entre celulares com o app em segundo plano.
- [ ] Testar login Google no PWA após autorizar `zapchatzap.web.app` no Firebase.

### Observação sobre grupos já criados

- Grupos criados antes da versão que grava `createdBy` e `adminUids` podem mostrar a lista, mas não ter um administrador identificável para as ações de gestão. Validar o grupo recém-criado com o APK mais recente; grupos antigos podem precisar ser recriados ou receber esses campos de forma controlada.

## Estado atual

- [x] Confirmado o projeto Firebase: `gen-lang-client-0740582324`.
- [x] Confirmado o banco Firestore usado pelo app: `ai-studio-android-zapchat-a4f5b7c9-fafa-4c96-a1a5-e0fe14c5f095`.
- [x] Confirmado no Console que o índice composto de `usernames` está **Activated**.
- [x] Confirmado no Console que `usernames/rikardofla22` tem `isDiscoverable: true` e tokens de busca para o prefixo/nome `ricardo`.
- [x] Confirmado pelo usuário que `isDiscoverable` está `true` nos documentos de perfil e de username.
- [x] No segundo telefone, a busca exata por `@rikardofla22` foi executada e retornou lista vazia.
- [x] A busca exata retornava vazia na versão com o problema; depois da anotação `@PropertyName` o usuário confirmou que encontrou Ricardo pelo username e nome completo.

## Problemas e correções aplicadas

- [x] **Salvar descoberta podia falhar para registros de username sem `createdAt`.** O app agora preserva o timestamp existente ou inicializa um se estiver ausente; a regra aceita registros legados sem esse campo. As regras foram publicadas pelo usuário.
- [x] **Interruptor voltava ao estado antigo ao navegar entre telas.** A cópia repetida dos dados observados do Firestore podia sobrescrever o estado local. O estado de descoberta foi movido para `ProfileViewModel` e atualizado após salvar com sucesso.
- [x] O APK com a alteração de estado foi compilado e instalado no primeiro telefone.
- [x] O usuário confirmou que a opção permanece ligada ao alternar entre menus.
- [x] **Busca no segundo telefone resolvida.** O usuário confirmou que o perfil passou a ser encontrado pelo username e pelo nome completo.
- [x] Encontrado um problema de diagnóstico: a busca exata ignorava `PERMISSION_DENIED` e podia apresentar uma leitura negada como “ninguém encontrado”. O código foi alterado para propagar o erro com mensagem específica.
- [x] APK de diagnóstico recompilado e instalado no segundo telefone durante as tentativas de diagnóstico.
- [x] Usuário confirmou que o `userId` do índice e o UID comparado da conta Evelyn são diferentes; a hipótese de filtro por usuário atual parece descartada.
- [x] O APK foi atualizado novamente para exibir erro específico se o documento de username não existir no banco consultado, não puder ser interpretado, estiver com campos inconsistentes ou representar a conta atual.
- [x] Usuário relatou que, após instalar a versão anterior no telefone da Evelyn, não percebeu mensagem de erro.
- [x] A tela foi alterada para manter erros da busca visíveis no resultado, limpar resultados antigos ao iniciar uma nova consulta e não depender apenas de snackbar temporário.
- [x] APK recompilado com o erro persistente na tela.
- [x] Nova captura mostrou que o app interpreta `isDiscoverable` como `false` para `rikardofla22`, embora o Console mostre `true`; a conta que busca tem UID diferente.
- [x] Leituras da busca por username e por tokens de nome foram alteradas para exigir dados do servidor, evitando cache local antigo.
- [x] APK recompilado com leituras do servidor e correção de desserialização; usuário confirmou que encontrou o perfil depois da correção.
- [x] Identificada causa provável da divergência: a propriedade Kotlin `isDiscoverable` era lida por `toObject()` sem `@PropertyName`, então o modelo podia receber o padrão `false` mesmo com o campo `isDiscoverable: true` no Firestore.
- [x] `UserProfile` e `UsernameEntry` agora anotam os acessores com `@get:PropertyName("isDiscoverable")` e `@set:PropertyName("isDiscoverable")`.
- [x] Recompilação da correção `@PropertyName` concluída com sucesso (`:app:assembleDebug`).
- [x] Usuário confirmou que o perfil apareceu na busca pelo username e pelo nome completo após a correção `@PropertyName`.
- [x] Abertura de conversa confirmada depois da atualização/publicação das regras de leitura inicial.
- [x] Envio e recebimento de mensagem entre os dois telefones confirmados; o push real permanece pendente.

## Testes feitos

- [x] Compilação Kotlin e geração do APK de debug concluídas com sucesso (`:app:assembleDebug`).
- [x] APK anterior instalado no telefone conectado ao notebook.
- [ ] Tentativa de instalar o APK recém-compilado no telefone conectado: não havia dispositivo/emulador conectado ao ADB nesta sessão.
- [x] Inspeção visual do Perfil mostrou o interruptor ligado e a mensagem de salvamento concluído.
- [x] Inspeção do Console mostrou o documento `usernames/rikardofla22` descobrível e tokens começando por `ri`, `ric`, `rica`, `ricar`, `ricard`, `ricardo`.
- [x] Captura do segundo telefone confirmou a consulta `@rikardofla22` e o estado “Ninguém encontrado”.
- [x] Usuário instalou o APK de diagnóstico no telefone da conta `evellyncris25` e repetiu a busca; continua sem encontrar o perfil.
- [x] Resultado literal da nova tentativa: “Ninguém encontrado” (não foi exibido erro de permissão/consulta).
- [ ] Testes JavaScript das regras do Firestore não executados: o ambiente não tem as dependências Node do projeto e o Firebase Emulator exige JDK 21 ou superior; o ambiente disponível tinha JDK 17.
- [x] Busca pelo username correto no segundo telefone concluída; usuário confirmou que passou a encontrar o perfil.
- [x] Captura de 28/11 confirma que a busca retorna Ricardo Martins e `@rikardofla22`; ao tocar no resultado, aparece `PERMISSION_DENIED`.
- [x] Causa do erro ao abrir o contato localizada: `startOrGetConversation` lê o documento determinístico de conversa antes de criá-lo, mas as regras só permitiam leitura se o documento já listasse a pessoa como participante.
- [x] Regra local ajustada para permitir `get` do caminho determinístico da conversa quando o UID autenticado é um dos componentes do ID; leitura de listas continua restrita a participantes.
- [x] Regra local de criação do contato reforçada para exigir que `contactUid` corresponda ao ID do documento.
- [x] Adicionados casos de teste para leitura inicial de conversa inexistente e gravação do contato do próprio usuário.

## Próximos passos

- [x] Buscar **`@rikardofla22`** e **`Ricardo Martins`** no telefone da conta `evellyncris25`; usuário confirmou ambos os resultados.
- [x] Regras de leitura inicial publicadas no banco `ai-studio-android-zapchat-a4f5b7c9-fafa-4c96-a1a5-e0fe14c5f095`; o usuário confirmou a abertura da conversa após a correção.
- [ ] Conferir o campo `userId` de `usernames/rikardofla22` e comparar com o UID do usuário autenticado como `evellyncris25`; a busca exclui perfis com `userId` vazio ou igual ao usuário atual.
- [ ] Se `@rikardofla22` aparecer, testar também **`Ricardo Martins`**. Se a busca pelo nome falhar, abrir o documento no Console e confirmar que `nameSearchTokens` inclui os prefixos de `martins` até `martins`.
- [ ] Se `@rikardofla22` não aparecer, registrar uma captura da busca no app com o texto digitado e a mensagem exibida. Conferir também se a busca terminou sem erro/snackbar.
- [ ] Se a busca por username funcionar e a busca por nome não, corrigir ou reconstruir os tokens de nome no índice.
- [ ] Se ambas falharem, verificar no segundo telefone a versão instalada, o projeto/database usados pelo app e se as regras publicadas correspondem ao banco nomeado acima.

## Perfil de teste

- [ ] `@zapchat_teste` **não foi criado**. A tentativa de criar um usuário anônimo pela API do Firebase foi recusada com `ADMIN_ONLY_OPERATION`; nenhum documento foi gravado.
- [ ] Se ainda for necessário, criar manualmente no Console o documento `usernames/zapchat_teste` com `userId`, `username`, `displayName`, `nameSearchTokens`, `bio` e `isDiscoverable: true`. Esse registro serve apenas para validar a busca e não pode responder mensagens.

## Observações

- O username confirmado na captura do Console é `rikardofla22`, não `rikardofla25`.
- O print atual mostra apenas parte de `nameSearchTokens`; a presença do token `martins` ainda precisa ser confirmada visualmente.
- A mensagem “Perfil atualizado com sucesso” e o estado ligado na tela não substituem o teste de busca em outro aparelho.
- O APK de debug recém-compilado está em `app/build/outputs/apk/debug/app-debug.apk`.
- A regra de conversa foi alterada localmente; publicar as regras não requer gerar outro APK.

## Notificações push e anexos

- [x] Confirmado que o app obtém token FCM e salva em `users/{uid}.fcmToken` no Firestore.
- [x] Barra de mensagem ajustada para mostrar só o ícone de anexo; o menu oferece **Foto** e **Documento**.
- [x] APK de debug compilado com sucesso para a mudança do menu de anexos.
- [x] Push implementado e publicado pela Edge Function `zapchat-gateway` no Supabase.
- [ ] Instalar APK atualizado nos dois celulares e testar anexos e notificações com o app em segundo plano.
- [ ] Chamadas e envio de áudio permanecem como próxima etapa, conforme combinado.

### Diagnóstico do teste entre dois celulares (28/11/2026)

- [x] Usuário testou em dois celulares e não recebeu notificação push.
- [x] Logs remotos confirmam chamadas à função, mas `sync_profile` falha com Postgres `42501` (permissão negada); não há registro de `send_message`/FCM no período observado.
- [x] Raiz localizada na seleção da chave administrativa: função preferia a chave `default` do mapa em vez da chave `service_role` dedicada. Ajustada localmente para priorizar `SUPABASE_SERVICE_ROLE_KEY` e usar `service_role` do mapa como fallback.
- [x] Função `zapchat-gateway` republicada (versão 2) após corrigir a seleção da chave administrativa.
- [ ] Confirmar o resultado do próximo `sync_profile` sem `42501` (aguarda o app abrir em um aparelho após o deploy).
- [ ] Depois, enviar mensagem com o app de destino em segundo plano e conferir log de `send_message`, `push_sent_at` e recebimento da notificação.
- [x] Teste do botão no aparelho foi confirmado pelo usuário; log da função registra `FCM test notification accepted`.
- [x] Mensagem real ainda falha antes de chamar FCM: logs mostram `permission denied for table profiles` (`42501`) ao gravar o perfil via PostgREST usando chave de serviço.
- [x] Adicionado GRANT explícito mínimo para `service_role` nas tabelas `profiles`, `conversations` e `messages`, no esquema base e na migração `202611280002_service_role_table_grants.sql`.
- [ ] Executar essa migração no Supabase SQL Editor; após o GRANT, reabrir app e enviar mensagem real para confirmar ausência de 403/42501.
- [x] Adicionado botão **Enviar notificação de teste** no Perfil. Ele envia um push para o token FCM do próprio usuário, sem passar pelo Postgres, para separar problemas de FCM/dispositivo da falha de sincronização Supabase.
- [x] O teste retorna mensagem se não houver token e retorna o código de rejeição do FCM se o Firebase negar o envio.
- [x] Função Supabase publicada na versão 4; erro de permissão do upsert de perfil agora registra o detalhe do Postgres nos logs, sem registrar tokens ou credenciais.
- [x] APK recompilado com botão e tratamento de push de teste.
- [ ] Executar **Perfil → Notificações push → Enviar notificação de teste** no telefone Andrew234 e guardar o resultado mostrado na tela.
- [ ] Consultar logs da função após o teste e conferir se o FCM aceitou a mensagem; depois enviar mensagem real entre celulares para verificar o caminho completo.
- [x] Investigação dos registros no horário do teste anterior: houve respostas HTTP 200 do gateway, mas sem log explícito de sucesso do FCM; tentativas de sincronização de perfil seguem retornando 403/42501 (permissão na tabela `profiles`).
- [x] O push de teste agora inclui payload `notification` além dos dados, para o Android também exibi-lo automaticamente em segundo plano; a tela mostra “Enviando...” e resultado também em snackbar.
- [x] Edge Function republicada e APK recompilado com o feedback de andamento.
- [x] Detectada causa provável de “Você” no nome: `sendMessage` substituía `participantNames[uid]` pelo fallback literal `Você` quando o perfil local ainda carregava. O envio agora preserva o mapa de nomes existente.
- [x] APK recompilado com a correção para não sobrescrever o nome do contato ao enviar mensagem.
- [x] Prévia da conversa ajustada para mostrar `Você: ...` somente quando a última mensagem foi enviada pela conta atual; nomes dos contatos permanecem como antes.
- [x] APK recompilado após o ajuste da prévia.
- [ ] A descrição “nome exibido como Você” precisa de captura da tela do histórico para distinguir se se refere ao nome do contato ou ao indicador de autoria.
- [x] Adicionada ação **Remover da minha lista** com confirmação; ela oculta a conversa apenas para quem remove e preserva as mensagens e a conversa do outro participante.
- [x] Ao iniciar novamente o chat, o app atualiza os nomes dos participantes salvos, para corrigir nome desatualizado na conversa reutilizada.
- [x] Regras do Firestore permitem o campo opcional `hiddenFor` e as atualizações de remoção/reabertura; regras publicadas pelo CLI em 28/11/2026.
- [x] APK compilado com sucesso para a ação de remover e atualizar o nome.
- [x] Regras Firestore atualizadas publicadas pelo CLI; instalar o APK nos aparelhos continua necessário para validar a mudança.
- [ ] Reabrir a conversa pelo contato e confirmar o nome exibido; as mensagens antigas permanecem, pois a ação remove apenas da lista deste usuário.

## Verificação da gravação de mensagens no Supabase

- [x] Confirmado no fluxo do app: a mensagem é gravada primeiro no Firestore (`ChatRepository.sendMessage`) e, em seguida, o app tenta copiar a mensagem para `public.messages` via PostgREST.
- [x] Diagnóstico inicial: a versão anterior não tinha URL/chave Publishable configuradas e retornava sucesso sem fazer a cópia.
- [x] Corrigido o fluxo anterior que enviava chave pública como Bearer; agora a Edge Function valida o Firebase ID token e confirma os dados no Firestore.
- [ ] A gravação e o push ainda aguardam teste real nos celulares; a vinculação CLI, segredo por nome e publicação da função já foram confirmados.
- [x] Começada implementação da Edge Function autenticada por Firebase ID token; ela lê o perfil/conversa/mensagem no Firestore, replica a mensagem no Supabase e envia FCM do lado do servidor.
- [x] Adicionada migração SQL para deduplicar cópias por ID Firestore e registrar estado do push.
- [x] App alterado para chamar a Edge Function com Firebase ID token; service-role/secret key não é incluída no APK.
- [x] APK recompilado com sucesso após a integração com a Edge Function.
- [x] Sintaxe TypeScript da Edge Function validada pelo parser Prettier.
- [x] Usuário informou que executou o esquema base e a migração SQL no Supabase.
- [x] Configurada chave Publishable no build; adicionado Secret FCM por nome; função publicada.
- [x] Usuário informou que criou um par novo de chaves Publishable/Secret no Supabase.
- [x] Supabase CLI foi vinculado ao projeto `falai` (`igejcydzzcscojmpxgpi`).
- [x] Verificação remota de Secret feita somente pelo nome; o conteúdo não foi lido.
- [x] `FIREBASE_SERVICE_ACCOUNT_JSON` foi confirmado apenas pelo nome no ambiente de Secrets do projeto; o valor não foi lido.
- [x] Edge Function `zapchat-gateway` publicada no projeto `falai`; CLI confirmou estado ACTIVE e validação do gateway desativada para validar Firebase ID tokens no próprio código.
- [x] `.env` local ignorado pelo Git foi preenchido pelo CLI somente com URL do Supabase e chave `sb_publishable`; nenhum valor de chave foi exibido.
- [x] APK recompilado com a URL Supabase e Publishable key; ambos foram confirmados presentes sem imprimir a chave.
- [ ] Instalar esse APK nos dois celulares, confirmar que os perfis/token FCM sincronizam e testar texto, foto, documento e push com o app de destino em segundo plano.
- [ ] Confirmar no Supabase que as linhas aparecem em `public.messages` e que `push_sent_at` recebe timestamp depois do push aceito pelo FCM.
- [ ] Captura do painel expôs visualmente a chave legada `service_role`; criar as novas chaves Supabase, migrar os consumidores e desativar as chaves legadas expostas.
- [x] Captura do SQL Editor retornou `relation "public.messages" does not exist`; a migração foi executada antes da criação do esquema base.
- [x] Usuário informou que executou primeiro `supabase/schema.sql` e depois `migrations/202611280001_message_sync_and_push.sql`.

## PWA e publicação

- [x] Implementação web encontrada em `web/` (telas de autenticação, conversas, contatos, perfil, service workers e manifest).
- [x] Configurado Firebase Hosting para servir `web/` no site `zapchatzap`.
- [x] Configuração pública Supabase do `.env` aplicada ao frontend web sem incluir chave privilegiada.
- [x] Publicado em `https://zapchatzap.web.app` no projeto `gen-lang-client-0740582324`.
- [x] Verificados HTTP 200 para página inicial, manifest, service worker, FCM service worker e módulo principal.
- [ ] Configurar chave VAPID para ativar notificações push no navegador.
- [ ] Adaptar a conexão web para o Firestore nomeado do Android; o SDK web atual usa o banco `(default)` por padrão, e este projeto só tem o banco nomeado.

## Login Google no PWA

- [x] Adicionado botão **Continuar com Google** à tela de login do PWA.
- [x] Login usa popup em desktop e redirect em celulares; erros de provedor/domínio autorizado são apresentados em português.
- [x] Versão do cache do service worker incrementada para atualizar clientes já instalados.
- [x] Publicado novamente em `https://zapchatzap.web.app`.
- [x] Verificado HTTP 200 para a página, `auth.js`, `app.js` e service worker; o `auth.js` servido contém o botão Google.
- [ ] Testar login Google real no navegador. O domínio `zapchatzap.web.app` precisa constar em Firebase Authentication > Settings > Authorized domains, e o provedor Google deve estar habilitado.

## Recursos Android de conversa

- [x] Adicionado fluxo de criação de grupo a partir dos contatos salvos, com nome e até 32 participantes.
- [x] Conversas em grupo atualizam contagem de não lidas para cada participante.
- [x] Adicionada resposta a mensagem, com referência e trecho citado armazenados junto à mensagem.
- [x] Adicionadas cores de fundo predefinidas, salvas na conversa para sincronizar entre aparelhos.
- [x] Ao abrir por notificação, conversa removida da lista `hiddenFor` para voltar ao histórico.
- [x] Nome de contato incorreto como “Você” substituído por nome do contato salvo no histórico; detalhe usa presença como fallback.
- [x] Regras locais ajustadas para grupos, respostas e fundo e publicadas no Firestore do banco usado pelo app.
- [x] Regras atualizadas publicadas no banco nomeado `ai-studio-android-zapchat-a4f5b7c9-fafa-4c96-a1a5-e0fe14c5f095` pelo Firebase CLI.
- [x] Campo de texto preservado quando o envio da mensagem falha, permitindo revisar e tentar novamente.
- [x] Modelo de conversa identifica grupos pelo nome ou número de participantes, mesmo se o booleano `isGroup` não for desserializado; propriedade anotada com nome Firestore explícito.
- [x] Informações do grupo exibem quantidade e lista de participantes com nome/avatar e selo de administrador.
- [x] Administradores podem editar nome/descrição, adicionar contatos salvos, promover/remover administradores e remover participantes.
- [x] Participantes podem sair do grupo; ao sair o último administrador, a administração passa ao próximo participante.
- [x] Regras Firestore publicadas com validação para edição administrativa e saída voluntária.
- [ ] Validar em dois celulares leitura de participantes, inclusão/remoção, promoção de admin e saída; confirmar alertas e sincronização.
- [x] APK Android recompilado com sucesso após as alterações.
- [ ] Instalar em pelo menos dois aparelhos e validar criação de grupo, resposta, cor compartilhada, nome e histórico.
- [ ] Chamadas de áudio/vídeo ainda dependem da integração WebRTC/sinalização e de teste de conectividade entre redes; não estão disponíveis neste APK.
