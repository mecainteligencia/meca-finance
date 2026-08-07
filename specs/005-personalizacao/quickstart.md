# Quickstart: Personalização do Sistema

## Sem contratos de API

Esta feature não adiciona nenhum endpoint REST/Route Handler. Leitura e escrita acontecem direto do client contra `configuracoes` via `@supabase/supabase-js` (anon key), coberto por RLS — o mesmo padrão de `AIConfigForm.tsx`. Por isso não há `contracts/` (não haveria OpenAPI a documentar).

## Passo a passo de implementação

1. **`src/lib/config.ts`**: adicionar `interface GeneralConfig` e `getGeneralConfig()` (server-side, usa `supabaseAdmin` só para leitura — leitura server-side é aceitável mesmo sendo dado público, segue o padrão de `getAIConfig()` já existente no mesmo arquivo). Não adicionar nenhuma função de save aqui.

2. **`src/components/Gerenciar/PersonalizacaoForm.tsx`** (novo, client component): campos de texto para nome do sistema, nome 1 e nome 2; input de arquivo de imagem que chama `fileParaBase64()` de `src/lib/imagem.ts` e mostra preview; botão salvar que faz `supabase.from('configuracoes').upsert(...)` direto, igual `AIConfigForm.tsx`.

3. **`src/app/configuracoes/page.tsx`**: adicionar `{ id: 'personalizacao', label: 'Personalização', icon: Brush }` (ou `Layout`) ao array `abas`, e renderizar `<PersonalizacaoForm />` quando a aba estiver ativa.

4. **`src/components/Layout/Sidebar.tsx`**: substituir os textos fixos "Pessoa 1" (linha ~59) e "Pessoa 2" (linha ~62) por estado carregado num `useEffect` (fetch direto em `configuracoes`, ou chamando uma função client equivalente a `getGeneralConfig`). Valores padrão como estado inicial do `useState`. Se `iconeAppBase64` estiver presente, renderizar uma tag `<img>` no lugar (ou ao lado) do texto.

5. **`src/components/Layout/MobileNav.tsx`**: nenhuma mudança — confirmado que não há nomes hardcoded (`grep -c "Pessoa 1" MobileNav.tsx` retorna 0).

## Verificação manual (sem framework de testes no projeto)

1. `npm run dev`, abrir `/configuracoes`, aba "Personalização".
2. Alterar nome do sistema e os dois nomes, salvar, verificar que a Sidebar atualiza sem reload forçado (ou após reload, conforme implementado).
3. Enviar uma foto tirada por celular (arquivo grande, formato HEIC se possível) como logo, confirmar que não trava e que o preview aparece.
4. Recarregar a página / abrir em aba anônima logada — confirmar que a personalização persiste (não é local ao navegador).
5. Limpar as chaves no banco (ou testar em ambiente novo) e confirmar que os valores padrão ("Financeiro" / "Pessoa 1" / "Pessoa 2", sem logo) aparecem sem erro.
6. Confirmar que favicon, ícone de instalação do PWA e `manifest.json` continuam intocados.
