# Quickstart / Validação manual: Aba de Compras

Pré-requisitos: `npm run dev`, autenticado no app, chave de IA configurada em Configurações → Inteligência (IA).

## 1. Lista de produtos (US1 — P1)

1. Abrir a aba **Compras** (Sidebar/MobileNav).
2. Verificar que os 35 produtos iniciais aparecem, todos **desmarcados**, só nomes (sem emojis).
3. Marcar "Ovo" e "Leite" → ficam como "precisa comprar" (destacados).
4. Recarregar a página → a marcação persiste.
5. Adicionar um produto novo ("Manteiga") → aparece na lista.
6. Tentar adicionar "ovo" (minúsculo) → bloqueado/ignorado por já existir (nome normalizado).
7. Remover/inativar "Manteiga" → some da lista.

## 2. Último valor e histórico (US2 — P2)

1. Com pelo menos uma compra registrada (ver seção 3), abrir a lista.
2. Cada produto com histórico exibe o **último valor pago** e a data ao lado do nome.
3. Produto sem compra → mostra "sem histórico", nunca um valor de outro produto.
4. Abrir o histórico de um produto com compras em meses diferentes → valores **agrupados por mês**.
5. Conferir o **total do mês** de supermercado.

## 3. Registrar compra por NFC-e (US3 — P2)

1. Clicar em "Registrar compra" e colar o **link da NFC-e** (do QR Code do cupom).
2. Aguardar o estado "processando" (UI não trava).
3. Ver a **tabela de conferência**: itens do cupom com valor e o produto sugerido pela IA.
4. Item não identificado → usar o campo para **escolher um produto existente ou adicionar um novo**.
5. Ajustar o que precisar e **Confirmar**.
6. Verificar:
   - Itens gravados no histórico com a data da compra.
   - "Último valor gasto" dos produtos atualizado.
   - Item cujo produto foi escolhido manualmente é **reconhecido automaticamente** numa próxima importação com o mesmo texto de cupom (aprendizado).
7. Reenviar o **mesmo** link → não duplica a compra (idempotência por `chave_nfe`).

## 4. Fallback manual (FR-015)

1. Sem cupom, registrar uma compra manualmente (produto, valor, data).
2. Confirmar que entra no histórico e no total mensal como origem "manual".

## Checagens de não-regressão

- `npm run lint` sem novos erros.
- A feature é isolada: nenhuma transação nova aparece em Dashboard/Receitas por causa de uma compra de supermercado (FR-013).
