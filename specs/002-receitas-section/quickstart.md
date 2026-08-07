# Quickstart: Verificar a Seção Receita

Pré-requisitos: `.env.local` configurado; `npm install` feito.

```bash
npm run dev
# abrir http://localhost:3000/receitas
```

## Roteiro de verificação manual

### 1. Navegação (FR-001)
- [ ] "Receitas" aparece na sidebar (desktop) e na barra inferior (mobile).
- [ ] Clicar leva a `/receitas` e o item fica ativo.

### 2. Listagem consolidada (US1 / FR-002, FR-003, FR-004)
- [ ] Todas as entradas de receita do mês selecionado aparecem com descrição, valor, origem e data.
- [ ] Uma receita criada pelo formulário do dashboard também aparece aqui (mesma fonte).
- [ ] O total do mês é exibido e bate com "Receitas" do resumo do dashboard para o mesmo mês (SC-003).
- [ ] Trocar o mês no seletor atualiza lista e total sem recarregar a página (FR-014).

### 3. Estado vazio (FR-013 / SC-005)
- [ ] Em um mês sem receita, aparece mensagem de vazio e total zero, sem erro.

### 4. Adicionar com data (US2 / FR-005..FR-009)
- [ ] Botão de adicionar abre o modal em modo receita (ou permite alternar para receita).
- [ ] Preencher descrição, valor, origem e **data** e salvar → entrada aparece na lista.
- [ ] Informar data de outro mês → entrada aparece ao selecionar aquele mês (FR-006).
- [ ] Tentar salvar sem valor ou sem data → bloqueado com aviso (FR-007).
- [ ] Valor 0 ou negativo → bloqueado (FR-008).
- [ ] Criar uma origem nova pelo botão "+ Nova" → fica disponível e selecionada (FR-009).

### 5. Sem origem (FR-009a)
- [ ] Entrada sem origem mostra rótulo "Sem origem" e um botão que abre a edição para informar a origem.

### 6. Editar / excluir (US3 / FR-010, FR-011)
- [ ] Editar valor ou data de uma entrada → reflete na lista e no total.
- [ ] Mudar a data para outro mês → some do mês anterior, aparece no novo.
- [ ] Excluir (com confirmação) → some da lista e do total.
- [ ] Após qualquer CRUD, o resumo do dashboard permanece consistente (FR-012).

### 7. Origem removida (FR-009b) — verificação de banco
- [ ] Remover uma origem em uso → entradas permanecem e viram "Sem origem" (nenhuma apagada).
- [ ] Confirmar que a FK `transacoes.origem_receita_id` é `ON DELETE SET NULL`; ajustar via migração mínima se não for.
