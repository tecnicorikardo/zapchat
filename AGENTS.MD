
rule_content = """# Regras Padrão para Criação e Alteração de Código

## 1. Princípios Gerais

### 1.1 Qualidade do Código
- Escreva código limpo, legível e bem documentado
- Siga as convenções de estilo da linguagem utilizada
- Mantenha funções e métodos pequenos e com responsabilidade única
- Evite duplicação de código (DRY - Don't Repeat Yourself)
- Priorize a simplicidade sobre a complexidade desnecessária

### 1.2 Manutenibilidade
- Adicione comentários explicativos apenas quando necessário
- Documente funções públicas com docstrings/comentários apropriados
- Use nomes descritivos para variáveis, funções e classes
- Mantenha o código modular e facilmente testável

## 2. Processo de Desenvolvimento

### 2.1 Antes de Criar/Alterar Código
- [ ] Entenda completamente os requisitos
- [ ] Verifique se já existe funcionalidade similar no código base
- [ ] Planeje a abordagem antes de implementar
- [ ] Considere impactos em outras partes do sistema

### 2.2 Durante a Implementação
- [ ] Siga as melhores práticas da linguagem/framework
- [ ] Implemente tratamento de erros adequado
- [ ] Valide entradas de dados
- [ ] Mantenha consistência com o código existente
- [ ] Não introduza dependências desnecessárias

### 2.3 Após a Implementação
- [ ] Revise o código criado/alterado
- [ ] Verifique se não há warnings ou erros
- [ ] Teste manualmente se aplicável
- [ ] Atualize documentação relacionada se necessário

## 3. Boas Práticas Específicas

### 3.1 Segurança
- Nunca exponha credenciais ou dados sensíveis no código
- Valide e sanitize todas as entradas externas
- Use bibliotecas atualizadas e seguras
- Implemente autenticação e autorização quando necessário

### 3.2 Performance
- Otimize apenas após identificar gargalos reais
- Evite operações desnecessárias em loops
- Use estruturas de dados adequadas para cada caso
- Considere caching quando apropriado

### 3.3 Tratamento de Erros
- Use try-catch/except de forma específica (evite capturar exceções genéricas)
- Forneça mensagens de erro claras e úteis
- Logue erros adequadamente para debug
- Implemente fallbacks quando possível

## 4. Versionamento e Commits

### 4.1 Mensagens de Commit
- Use mensagens claras e descritivas
- Siga o formato: `[tipo]: descrição curta`
- Tipos comuns: feat, fix, docs, style, refactor, test, chore
- Exemplo: `feat: add user authentication module`

### 4.2 Branches
- Crie branches específicos para cada feature/bugfix
- Nomeie branches de forma descritiva: `feature/nome-da-feature` ou `fix/nome-do-bug`

## 5. Testes

### 5.1 Requisitos
- Escreva testes para novas funcionalidades
- Mantenha cobertura de testes adequada
- Teste casos de borda e cenários de erro
- Use mocks/stubs quando necessário para isolar unidades

### 5.2 Tipos de Teste
- Unitários: teste funções/métodos individuais
- Integração: teste interação entre componentes
- E2E: teste fluxos completos quando crítico

## 6. Revisão de Código

### 6.1 Checklist de Auto-Revisão
- [ ] O código resolve o problema proposto?
- [ ] Está seguindo as convenções do projeto?
- [ ] Há tratamento adequado de erros?
- [ ] O código está bem documentado?
- [ ] Foram adicionados testes quando necessário?
- [ ] Não há código morto ou comentado desnecessário?
- [ ] As dependências são realmente necessárias?

### 6.2 Pontos de Atenção
- Complexidade ciclomática elevada
- Funções muito longas (>50 linhas)
- Aninhamento excessivo de condicionais
- Variáveis com nomes pouco claros
- Código duplicado
- Falta de validação de entrada

## 7. Documentação

### 7.1 Código
- Docstrings para funções/métodos públicos
- Comentários para lógica complexa
- README atualizado para mudanças significativas

### 7.2 API/Interfaces
- Documente endpoints, parâmetros e respostas
- Inclua exemplos de uso
- Mantenha changelog atualizado

## 8. Considerações Finais

- **KISS** (Keep It Simple, Stupid): Prefira soluções simples
- **YAGNI** (You Ain't Gonna Need It): Não implemente funcionalidades "por precaução"
- **SOLID**: Aplique princípios SOLID quando fizer sentido
- **Clean Code**: Código deve ser fácil de ler e entender

---

**Nota:** Estas regras são diretrizes gerais. Adapte conforme as necessidades específicas do projeto e tecnologias utilizadas.
"""

print(rule_content)
print("\n" + "="*80)
print("Contagem de caracteres:", len(rule_content))
print("="*80)

# Result
# Regras Padrão para Criação e Alteração de Código

## 1. Princípios Gerais

### 1.1 Qualidade do Código
- Escreva código limpo, legível e bem documentado
- Siga as convenções de estilo da linguagem utilizada
- Mantenha funções e métodos pequenos e com responsabilidade única
- Evite duplicação de código (DRY - Don't Repeat Yourself)
- Priorize a simplicidade sobre a complexidade desnecessária

### 1.2 Manutenibilidade
- Adicione comentários explicativos apenas quando necessário
- Documente funções públicas com docstrings/comentários apropriados
- Use nomes descritivos para variáveis, funções e classes
- Mantenha o código modular e facilmente testável

## 2. Processo de Desenvolvimento

### 2.1 Antes de Criar/Alterar Código
- [ ] Entenda completamente os requisitos
- [ ] Verifique se já existe funcionalidade similar no código base
- [ ] Planeje a abordagem antes de implementar
- [ ] Considere impactos em outras partes do sistema

### 2.2 Durante a Implementação
- [ ] Siga as melhores práticas da linguagem/framework
- [ ] Implemente tratamento de erros adequado
- [ ] Valide entradas de dados
- [ ] Mantenha consistência com o código existente
- [ ] Não introduza dependências desnecessárias

### 2.3 Após a Implementação
- [ ] Revise o código criado/alterado
- [ ] Verifique se não há warnings ou erros
- [ ] Teste manualmente se aplicável
- [ ] Atualize documentação relacionada se necessário

## 3. Boas Práticas Específicas

### 3.1 Segurança
- Nunca exponha credenciais ou dados sensíveis no código
- Valide e sanitize todas as entradas externas
- Use bibliotecas atualizadas e seguras
- Implemente autenticação e autorização quando necessário

### 3.2 Performance
- Otimize apenas após identificar gargalos reais
- Evite operações desnecessárias em loops
- Use estruturas de dados adequadas para cada caso
- Considere caching quando apropriado

### 3.3 Tratamento de Erros
- Use try-catch/except de forma específica (evite capturar exceções genéricas)
- Forneça mensagens de erro claras e úteis
- Logue erros adequadamente para debug
- Implemente fallbacks quando possível

## 4. Versionamento e Commits

### 4.1 Mensagens de Commit
- Use mensagens claras e descritivas
- Siga o formato: `[tipo]: descrição curta`
- Tipos comuns: feat, fix, docs, style, refactor, test, chore
- Exemplo: `feat: add user authentication module`

### 4.2 Branches
- Crie branches específicos para cada feature/bugfix
- Nomeie branches de forma descritiva: `feature/nome-da-feature` ou `fix/nome-do-bug`

## 5. Testes

### 5.1 Requisitos
- Escreva testes para novas funcionalidades
- Mantenha cobertura de testes adequada
- Teste casos de borda e cenários de erro
- Use mocks/stubs quando necessário para isolar unidades

### 5.2 Tipos de Teste
- Unitários: teste funções/métodos individuais
- Integração: teste interação entre componentes
- E2E: teste fluxos completos quando crítico

## 6. Revisão de Código

### 6.1 Checklist de Auto-Revisão
- [ ] O código resolve o problema proposto?
- [ ] Está seguindo as convenções do projeto?
- [ ] Há tratamento adequado de erros?
- [ ] O código está bem documentado?
- [ ] Foram adicionados testes quando necessário?
- [ ] Não há código morto ou comentado desnecessário?
- [ ] As dependências são realmente necessárias?

### 6.2 Pontos de Atenção
- Complexidade ciclomática elevada
- Funções muito longas (>50 linhas)
- Aninhamento excessivo de condicionais
- Variáveis com nomes pouco claros
- Código duplicado
- Falta de validação de entrada

## 7. Documentação

### 7.1 Código
- Docstrings para funções/métodos públicos
- Comentários para lógica complexa
- README atualizado para mudanças significativas

### 7.2 API/Interfaces
- Documente endpoints, parâmetros e respostas
- Inclua exemplos de uso
- Mantenha changelog atualizado

## 8. Considerações Finais

- **KISS** (Keep It Simple, Stupid): Prefira soluções simples
- **YAGNI** (You Ain't Gonna Need It): Não implemente funcionalidades "por precaução"
- **SOLID**: Aplique princípios SOLID quando fizer sentido
- **Clean Code**: Código deve ser fácil de ler e entender

---

**Nota:** Estas regras são diretrizes gerais. Adapte conforme as necessidades específicas do projeto e tecnologias utilizadas.


================================================================================

================================================================================
