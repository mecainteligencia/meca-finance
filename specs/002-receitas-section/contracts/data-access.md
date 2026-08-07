# Data Access Contract: Seção Receita

Não há endpoints REST novos. O acesso é direto via cliente Supabase (`src/lib/supabase.ts`), no mesmo padrão do restante do app. Este documento é o "contrato" das operações.

## 1. Carregar origens (para o formulário)

```ts
supabase.from('origens_receita').select('*').order('nome');
```
→ `OrigemReceita[]`. (Idêntico ao dashboard.)

## 2. Listar entradas de receita do mês

```ts
const { inicio, fim } = buildRange(filtroMes); // 'YYYY-MM-01' .. último dia
supabase
  .from('transacoes')
  .select('*, origens_receita(*)')
  .gt('valor', 0)
  .gte('data_transacao', inicio)
  .lte('data_transacao', fim)
  .order('data_transacao', { ascending: false });
```
→ `Transacao[]`. Aplicar em memória o filtro de exclusão `!isPagamentoFatura(t)` (reusar helper do dashboard).

**Total do mês**: `soma de t.valor` sobre a lista filtrada.

## 3. Criar entrada de receita

Via `TransactionForm` (modo receita) — insere em `transacoes`:
```ts
supabase.from('transacoes').insert({
  descricao, valor: /* > 0 */, data_transacao, data_fatura: data_transacao,
  origem_receita_id: origemId || null, categoria_id: null,
  metodo_pagamento_id: null, criado_por,
});
```
(Comportamento já implementado no form; a seção apenas o invoca.)

## 4. Editar entrada

Via `TransactionForm` com `transacaoEditar` → `UPDATE` em `transacoes` por `id` (já implementado).

## 5. Excluir entrada

```ts
supabase.from('transacoes').delete().eq('id', id);
```
Precedido de `confirm()`. Recarregar a lista após.

## 6. Criar origem (dentro do form)

```ts
supabase.from('origens_receita').insert({ nome }).select().single();
```
(Já implementado em `TransactionForm.criarOrigem`.)

## Invariantes

- Toda entrada listada tem `valor > 0`.
- O total exibido na seção == soma de receita do mesmo mês no resumo do dashboard (SC-003), pois ambos derivam de `transacoes`.
- `origem_receita_id = null` é válido e renderizado como "Sem origem".
