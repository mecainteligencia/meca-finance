# Requirements Quality Checklist: Aba de Chat com IA

**Purpose**: Validar a qualidade, clareza e completude dos requisitos antes da implementação — com foco nos riscos desta feature: IA gravando dados financeiros, confirmação de escrita, deduplicação e consistência com o sistema existente.
**Created**: 2026-07-04
**Feature**: [spec.md](../spec.md)

## Segurança de Escrita & Confirmação

- [ ] CHK001 - O requisito de confirmação explícita cobre TODAS as operações de escrita (criar, alterar, apagar), sem exceção implícita? [Completeness, Spec §FR-004]
- [ ] CHK002 - Está especificado o que conta como "confirmação" quando o usuário digita texto livre ambíguo (ex.: "ok", "isso", "pode") versus o botão Confirmar? [Ambiguity, Spec §FR-004]
- [ ] CHK003 - O comportamento ao Cancelar está definido de forma mensurável (nada persistido, estado da proposta = cancelada)? [Clarity, Spec §FR-004, Data-model §PropostaTransacao]
- [ ] CHK004 - Há requisito que impeça gravação enquanto `camposFaltando` não estiver vazio? [Coverage, Data-model §PropostaTransacao]
- [ ] CHK005 - O critério "0 casos de gravação automática indevida" é objetivamente verificável a partir dos requisitos? [Measurability, Spec §SC-006]

## Comportamento da IA & Ambiguidade

- [ ] CHK006 - Está definido o comportamento quando falta um dado essencial (valor/tipo) versus um dado não-essencial (método/membro/parcela)? [Clarity, Spec §FR-007, §FR-003a]
- [ ] CHK007 - Os critérios para "categoria compatível" versus "outros/sinalizada" estão especificados de forma não-ambígua? [Ambiguity, Spec §FR-003, Edge Cases]
- [ ] CHK008 - As regras de conversão de datas relativas ("hoje/ontem/dia 5") para data concreta estão completas, inclusive fuso? [Completeness, Spec §FR-015]
- [ ] CHK009 - O tratamento de valor em formato brasileiro ("1.234,56") está especificado de forma testável? [Measurability, Spec §FR-015]
- [ ] CHK010 - Está definido o que acontece quando a IA retorna um JSON inválido/inesperado (degradação e preservação da mensagem)? [Edge Case, Spec §FR-017, Contract §assistant]
- [ ] CHK011 - Os requisitos de resposta a perguntas cobrem o caso "sem dados no período" de forma distinta de "erro"? [Coverage, Spec §FR-013]
- [ ] CHK012 - Está especificado como o assistente comunica o período/escopo considerado numa consulta ambígua? [Clarity, Spec §FR-014]
- [ ] CHK013 - As metas de acurácia (90% cadastro / 85% imagem) têm definição clara do que conta como "correto"? [Measurability, Spec §SC-002, §SC-003]

## Extração de Imagem & Extrato

- [ ] CHK014 - Está definido o comportamento para imagem ilegível ou que não é comprovante? [Edge Case, Spec §US2 cenário 2, §FR-016]
- [ ] CHK015 - A regra de escolha entre múltiplos valores numa imagem (subtotal vs. total) está especificada? [Clarity, Spec §US2 cenário 3]
- [ ] CHK016 - Os formatos de anexo suportados (imagem/CSV/texto/PDF?) estão delimitados sem ambiguidade? [Ambiguity, Assumptions, Contract §parse-extrato]
- [ ] CHK017 - Está definido o comportamento para anexo não suportado ou grande demais? [Edge Case, Spec §Edge Cases]
- [ ] CHK018 - O resumo de importação (quantidade, total, ignorados) tem todos os campos exigidos especificados? [Completeness, Spec §FR-009, §FR-010]

## Deduplicação & Idempotência

- [ ] CHK019 - O requisito de não-duplicação define claramente o critério de "lançamento já existente"? [Clarity, Spec §FR-010, Contract §parse-extrato]
- [ ] CHK020 - A idempotência ("reenviar o mesmo extrato → 100% ignorados") é mensurável e sem lacuna para parcelas com mesmo hash-base? [Measurability, Spec §SC-004]
- [ ] CHK021 - Está especificado o feedback ao usuário sobre quantos itens foram importados vs. ignorados? [Completeness, Spec §FR-010]
- [ ] CHK022 - Ajuste/remoção de item individual antes da confirmação está definido com efeito no total/quantidade? [Coverage, Spec §FR-011, Data-model §ItemLote]

## Consistência com o Sistema Existente

- [ ] CHK023 - Os campos da transação proposta pelo chat estão consistentes com os campos gravados pelo cadastro existente (método, membro, origem, parcelas)? [Consistency, Spec §FR-003, Data-model §Transacao]
- [ ] CHK024 - Há conflito entre "reutilizar dedup/insert existentes" e algum requisito de comportamento do chat? [Conflict, Plan §Summary]
- [ ] CHK025 - A terminologia (transação, proposta, lote, membro/criado_por) é usada de forma canônica e consistente em spec, data-model e contratos? [Consistency]
- [ ] CHK026 - Está especificado que a transação criada por chat aparece nas MESMAS telas do mês correspondente (painel/receita/despesas)? [Completeness, Spec §FR-005]

## Requisitos Não-Funcionais & Escopo

- [ ] CHK027 - O requisito de responsividade durante processamento (indicador + UI não travada) é verificável sem meta numérica? [Measurability, Spec §FR-020]
- [ ] CHK028 - O escopo de sessão-apenas do histórico está claro sobre o que persiste (transações) vs. o que some (conversa)? [Clarity, Spec §FR-019]
- [ ] CHK029 - As fronteiras de escopo (edição/exclusão e configurações fora do MVP) estão declaradas explicitamente? [Coverage, Assumptions]
- [ ] CHK030 - Os requisitos de acesso restrito à família logada estão especificados para todas as rotas novas? [Coverage, Spec §FR-018, Contracts]
- [ ] CHK031 - Está definido o comportamento quando a IA não está configurada (chave ausente)? [Edge Case, Contracts §Errors, Quickstart]
