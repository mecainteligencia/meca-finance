# Financeiro — controle financeiro familiar

App de finanças pessoais/familiares: transações, cartões de crédito, categorias, contas agendadas, receitas recorrentes, importação de extrato CSV, controle de compras de supermercado (com leitura de cupom fiscal por IA) e um assistente de chat. Login único, pensado para uma família usar o próprio Supabase — não é um serviço multiusuário compartilhado entre famílias diferentes.

**Stack**: Next.js 14 (App Router) + Supabase (Postgres + Auth) + IA (OpenRouter/Gemini/Anthropic, configurável).

> **Gratuito, e vai continuar sendo.** Você roda no seu próprio Supabase e na sua própria conta da Vercel — seus dados financeiros ficam com você, e ninguém mais tem acesso a eles.

## Rodar sua própria instância

Você não precisa instalar nada no computador nem saber programar. São 3 passos, tudo pelo navegador, e dá para fazer no plano gratuito do Supabase e da Vercel.

Cada família deve ter seu **próprio projeto Supabase**. O app foi feito para uso doméstico: quem consegue logar enxerga todos os dados daquele banco, sem separação por pessoa. É de propósito — marido e esposa precisam ver as mesmas contas. Mas significa que **duas famílias não podem dividir o mesmo projeto Supabase**, ou uma veria as finanças da outra.

### 1. Criar o banco de dados (Supabase)

1. Crie uma conta/projeto em [supabase.com](https://supabase.com) (tem plano gratuito).
2. Abra **SQL Editor** no painel do projeto, cole todo o conteúdo de [`schema.sql`](./schema.sql) e execute. Isso monta o banco inteiro — tabelas e regras de segurança. Rodar de novo por engano não estraga nada.
3. Em **Authentication > Users > Add user**, crie o(s) usuário(s) que vão logar no app (email + senha). Não existe tela de cadastro no app — é intencional, para não expor um formulário de criação de conta publicamente.

### 2. Publicar o app (Vercel)

1. Faça sua cópia deste repositório (botão **Use this template**, ou um fork).
2. Em [vercel.com](https://vercel.com), **Add New > Project** e importe essa sua cópia.
3. Ainda na tela de importação, abra **Environment Variables** e cadastre estas **três** (os valores estão no Supabase, em **Settings > API**):

   | Variável | Onde achar |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Settings > API > Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Settings > API > anon public |
   | `SUPABASE_SERVICE_ROLE_KEY` | Settings > API > service_role |

   > A `service_role` ignora as regras de segurança do banco. Nunca coloque `NEXT_PUBLIC_` na frente dela e nunca publique esse valor em lugar nenhum.

4. **Deploy**. Ao terminar, acesse a URL que a Vercel gerou e entre com o usuário do passo 1.

Só isso. **Todo o resto é configurado dentro do app**, sem mexer em código nem em variável de ambiente.

### 3. Primeiro uso

O `schema.sql` cria só a estrutura, sem nenhum dado de exemplo. Entre em **Configurações** e cadastre:

- **Cartões & contas** — seus métodos de pagamento
- **Categorias & metas** — para onde vai o dinheiro
- **Membros da família** (aba Personalização) — os nomes do seletor "quem lançou"
- **Inteligência (IA)** — sua chave da IA, se quiser categorização automática, chat e leitura de cupom fiscal por foto ([openrouter.ai](https://openrouter.ai/keys) tem modelos gratuitos)
- **Personalização** — nome do sistema e logo, opcional
- **Contas internas** — opcional, evita que transferência entre suas próprias contas conte como receita

## Atualizar para uma versão mais nova

Sua cópia é independente: ela **não** recebe as novidades sozinha. Quando quiser atualizar, você faz — e nada dos seus dados se perde no caminho.

> **Seus dados estão no Supabase, não no código.** Transações, categorias, contas — tudo vive no seu banco. O código é descartável: dá para trocar por inteiro que seu histórico continua lá.

### 1. Traga o código novo

**Se você não mexe em código** (o caminho mais simples): crie uma cópia nova a partir do template, com **Use this template**. Depois, na Vercel, aponte seu projeto para essa cópia em **Settings → Git**, ou crie um projeto novo com as mesmas 3 variáveis.

**Se você já editou o código** e quer manter suas mudanças, no terminal:

```bash
git remote add template https://github.com/mecainteligencia/meca-finance.git
git fetch template
git merge template/main --allow-unrelated-histories
```

Pode haver conflito nos arquivos que você alterou — resolva e faça o commit.

### 2. Rode o `schema.sql` de novo

No **SQL Editor** do seu Supabase, cole o [`schema.sql`](./schema.sql) atualizado e execute. Ele é feito para ser rodado quantas vezes for preciso: cria o que falta, ajusta o que mudou, e **não apaga nem sobrescreve nada** que já existe.

Esse passo é o que traz tabelas e colunas novas. Pular ele faz o app novo tentar usar campos que seu banco ainda não tem.

### 3. Publique

Se a Vercel não publicou sozinha depois do passo 1, force em **Deployments → ··· → Redeploy**.

### Como saber quando sai novidade

No topo desta página, clique em **Watch → Custom → Releases**. O GitHub te avisa por email a cada versão publicada, sem encher a caixa com cada commit.

## Configurações avançadas (opcionais)

Nada aqui é necessário para usar o app no dia a dia.

### Referência: todas as variáveis de ambiente

A regra é simples: **na Vercel vai só o que não dá para configurar dentro do app.** São **três**, e são as mesmas do passo 2:

| Variável | Precisa? |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | **Sim** |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **Sim** |
| `SUPABASE_SERVICE_ROLE_KEY` | **Sim** |

**Tudo o mais é configurado nas telas do app**, salvo no banco: chave e modelos de IA, membros da família, contas internas, nome do sistema, logo e as chaves de notificação. Não procure variável de ambiente para isso.

> Se você já usou uma versão anterior e cadastrou `VAPID_*` ou `CRON_SECRET` na Vercel, pode deixar como está: variável de ambiente tem prioridade sobre o que estiver no banco.

### Como cadastrar uma variável na Vercel

1. Abra o projeto em [vercel.com](https://vercel.com) e vá em **Settings → Environment Variables**.
2. Preencha **Key** (o nome exato da variável, respeitando maiúsculas) e **Value**.
3. Deixe os três ambientes marcados: **Production**, **Preview** e **Development**.
4. Clique em **Save** e repita para cada variável.
5. Vá em **Deployments**, abra o deploy mais recente, e no menu `···` escolha **Redeploy**.

> O passo 5 não é opcional. As variáveis entram no app durante a publicação — cadastrar sem republicar não muda nada no site que está no ar.

### As chaves de notificação

Não precisa gerar nada à mão. Em **Configurações → Notificações**, o botão **Gerar chaves** cria tudo de uma vez e salva no seu banco.

As chaves nascem dentro do seu navegador, pela mesma tecnologia de criptografia que ele usa em sites com cadeado. A chave secreta **não passa por servidor nenhum** — nem o meu, nem o de terceiros. É por isso que não recomendo os sites que geram chaves VAPID online: neles a chave secreta é criada no servidor de outra pessoa.

### Rodar no seu computador

Só faz sentido se você quiser **modificar o código**. Para apenas usar o sistema, o deploy na Vercel acima já basta — o `.env.local` existe exclusivamente para desenvolvimento local, e não é usado pela Vercel (lá as variáveis ficam no painel do projeto).

```bash
npm install
cp .env.local.example .env.local   # preencha as 3 variáveis do passo 2
npm run dev
```

Acesse `http://localhost:3000`.

### Esconder a chave de IA do navegador

Configure a IA pela tela **Configurações > Inteligência (IA)** — é o caminho normal e o recomendado.

O detalhe que essa seção existe para resolver: a chave fica salva no banco, e qualquer pessoa logada no seu app consegue lê-la pelo navegador. Numa instância familiar isso não é problema (quem entra já é da casa). Se ainda assim você preferir que a chave não seja legível, dá para mantê-la só no servidor, cadastrando `AI_API_KEY` nas variáveis da Vercel.

Nesse caso, atenção: passa a ser **tudo ou nada**. Existindo `AI_API_KEY` no ambiente, o app ignora por completo o que estiver salvo no banco e exige as outras três também como variáveis — `AI_BASE_URL`, `AI_MODEL` e `AI_MODEL_VISAO`. Esquecer o `AI_MODEL_VISAO` faz a leitura de fotos cair no modelo de texto e falhar, se ele não entender imagens.

### Lembretes de conta a vencer

Depois de ativar as notificações, falta agendar quem vai disparar o lembrete no horário certo.

O `vercel.json` já traz um agendamento diário. O problema é que, no plano gratuito, a Vercel roda no máximo **uma vez por dia**, num horário fixo (09:00 de Brasília). Como o app só envia depois do horário que você escolheu em **Configurações → Notificações**, escolher um horário mais tarde faz a única execução do dia acontecer cedo demais — e o lembrete nunca sai.

Para o horário escolhido valer de verdade, o Supabase pode chamar o app de minuto em minuto, de graça. Ele envia no máximo um lembrete por dia de cada tipo, então chamar com frequência não gera notificação repetida.

No painel do Supabase, em **SQL Editor**, troque `SEU-APP` pelo endereço do seu site e execute:

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'notif-payments-tick',
  '* * * * *',
  $$
  select net.http_post(
    url     := 'https://SEU-APP.vercel.app/api/notifications/run',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select valor from configuracoes where chave = 'cron_secret')
    ),
    body    := '{}'::jsonb
  );
  $$
);
```

O segredo não aparece em lugar nenhum: o próprio agendamento lê do banco na hora de chamar. Se preferir um serviço externo (cron-job.org, por exemplo), funciona igual — mas aí você precisa copiar o segredo, que está na tabela `configuracoes`, na linha `cron_secret`.

## Perguntas frequentes

### Quantas pessoas podem usar? Preciso criar um login para cada uma?

Não. Login e "membro da família" são coisas separadas: o login é quem **entra** no app, o membro é quem **gastou** o dinheiro. Dá para o casal dividir um login só e mesmo assim lançar despesas em nome de cada um, escolhendo no campo "quem lançou".

Se preferir logins separados, crie quantos quiser em **Authentication > Users**. Todos enxergam exatamente os mesmos dados — não existe conta privada dentro da mesma instância.

### Se eu renomear um membro, perco o histórico dele?

Não. Ao salvar um nome trocado, o app avisa quantos lançamentos estão no nome antigo e pergunta se você quer atualizá-los também. Confirmando, o histórico inteiro passa para o nome novo.

Se a troca for por **outra pessoa** ter passado a usar o app (e não uma correção de nome), responda Cancelar: o histórico de quem saiu fica preservado como estava.

### O ícone e o nome do app instalado no celular também mudam?

Mudam. O que você definir em **Configurações > Personalização** vale igual para o app instalado — o [manifest](./src/app/manifest.ts) e o ícone são gerados a partir do banco. Não precisa editar arquivo nenhum.

Sem logo enviado, o ícone cai no arquivo [`public/icons/icon-512x512.png`](./public/icons/) — esse sim se troca manualmente, se quiser outro padrão.

> O celular costuma guardar em cache o ícone e o nome de um app já instalado. Se você trocar depois de instalar, pode precisar desinstalar e instalar de novo para ver a mudança.

## Licença

MIT — veja [LICENSE](./LICENSE). Você pode usar e adaptar o sistema livremente, inclusive para a sua família ou o seu trabalho, mantendo o aviso de copyright original.
