# Data Model: Personalização do Sistema

Nenhuma tabela nova. Reaproveita a tabela `configuracoes` já existente (chave-valor), no mesmo padrão usado por `ai_api_key`, `ai_base_url`, `ai_model`, `ai_model_visao` (ver `src/lib/config.ts`).

## Entidade: linha de `configuracoes` (existente)

| Campo        | Tipo   | Descrição                          |
|--------------|--------|-------------------------------------|
| `chave`      | text   | Nome da chave de configuração (PK)  |
| `valor`      | text   | Valor armazenado                    |
| `updated_at` | timestamp | Última atualização               |

## Novas chaves usadas por esta feature

| Chave                  | Campo em `GeneralConfig` | Valor padrão (quando ausente) | Observação |
|------------------------|---------------------------|--------------------------------|------------|
| `nome_sistema`         | `nomeSistema`              | `'Financeiro'`                  | Texto livre curto |
| `nome_pessoa_1`        | `nomePessoa1`               | `'Pessoa 1'`                     | Exibido sem destaque de cor |
| `nome_pessoa_2`        | `nomePessoa2`               | `'Pessoa 2'`                        | Exibido com destaque verde (`#B5ED7A`) na Sidebar |
| `icone_app_base64`     | `iconeAppBase64`            | `''`                             | Data URI (`data:image/jpeg;base64,...`) gerada por `fileParaBase64()`; string vazia = sem logo customizado, Sidebar cai no texto |

## Interface TypeScript (`src/lib/config.ts`)

```typescript
export interface GeneralConfig {
  nomeSistema: string;
  nomePessoa1: string;
  nomePessoa2: string;
  iconeAppBase64: string;
}
```

## Regras de validação (derivadas dos Functional Requirements)

- **FR-001/FR-006**: se `nome_sistema` ausente ou vazio no banco → usar `'Financeiro'`. Nunca salvar string vazia por cima de um valor existente (edge case da spec: "nome de sistema vazio" mantém o valor anterior — validar no form antes do upsert, não deixar o banco decidir).
- **FR-002**: mesmo tratamento de fallback para `nome_pessoa_1` / `nome_pessoa_2`.
- **FR-003/FR-004**: `icone_app_base64` só é gravado após passar por `fileParaBase64()` (normalização/redimensionamento já embutidos na função).
- **FR-008**: falha de `fileParaBase64()` (raro — só se o arquivo não puder nem ser lido como Data URL) deve ser capturada no form e exibida ao usuário, sem interromper a página.

Sem migração de banco necessária — `configuracoes` já existe e aceita novas chaves livremente (chave-valor).
