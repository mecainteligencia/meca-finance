# Financeiro — controle financeiro familiar

App de finanças pessoais/familiares: transações, cartões de crédito, categorias, contas agendadas, receitas recorrentes, importação de extrato CSV e OFX, orçamento, objetivos e controle de compras de supermercado. A inteligência artificial é opcional (veja [Inteligência artificial: opcional](#inteligência-artificial-opcional)). Login único, pensado para uma família usar o próprio Supabase — não é um serviço multiusuário compartilhado entre famílias diferentes.

**Stack**: Next.js 14 (App Router) + Supabase (Postgres + Auth) + IA opcional (OpenRouter/Gemini/Anthropic, configurável, ou o Claude/ChatGPT da pessoa por conector).

> **Gratuito, e vai continuar sendo.** Você roda no seu próprio Supabase e na sua própria conta da Vercel — seus dados financeiros ficam com você, e ninguém mais tem acesso a eles.

## Rodar sua própria instância

Você não precisa instalar nada no computador nem saber programar. São 3 passos, tudo pelo navegador, e dá para fazer no plano gratuito do Supabase e da Vercel.

> **Instalação pelo botão da Vercel:** depois de publicado, o app abre sozinho a tela **Configuração inicial** (`/instalacao`), onde você cria o login da casa (um e-mail e uma senha para todos; os nomes de quem lança ficam dentro do app). Use o e-mail da sua conta do GitHub/Vercel: o envio padrão do Supabase só entrega nele. Por segurança a tela só funciona até 1 hora depois da publicação; passou, faça **Redeploy** na Vercel para reabrir. O cadastro pela API do Supabase fica fechado por uma trava no banco (`so_contas_do_app` no `schema.sql`): só vale login criado pelo próprio app, inclusive o **Add user** do painel do Supabase é recusado. Em seguida a tela guia a **recuperação de senha por e-mail**: colar o endereço do app em **Site URL** (Supabase, **Authentication > URL Configuration**, aberto pela Vercel em **Storage > Open in Supabase**), que a integração deixa como `localhost:3000`. Confirmado, "Esqueci minha senha" manda o link por e-mail (chave `recuperacao_por_email`); o passo também fica em **Configurações > Segurança**. Troca de senha: **Configurações > Segurança > Senha do app**. Senha esquecida e o e-mail não chega: apague o login em **Authentication > Users** no Supabase; sem nenhum login, a Configuração inicial reabre por 1 hora (os dados ficam, nenhuma tabela depende do login). "Entrar com código por e-mail" continua escondido até você fazer os passos 2.5 a 2.7 e rodar `insert into configuracoes (chave, valor) values ('login_por_email', 'true') on conflict (chave) do update set valor = 'true';` no SQL Editor.

Cada família deve ter seu **próprio projeto Supabase**. O app foi feito para uso doméstico: quem consegue logar enxerga todos os dados daquele banco, sem separação por pessoa. É de propósito — marido e esposa precisam ver as mesmas contas. Mas significa que **duas famílias não podem dividir o mesmo projeto Supabase**, ou uma veria as finanças da outra.

### 1. Criar o banco de dados (Supabase)

1. Crie uma conta/projeto em [supabase.com](https://supabase.com) (tem plano gratuito).
2. Guarde a **senha do banco** que você definiu ao criar o projeto: ela entra no passo 2. O próprio app monta as tabelas na primeira publicação. Se preferir fazer à mão, abra **SQL Editor**, cole todo o [`schema.sql`](./schema.sql) e execute; rodar de novo não estraga nada.
3. Em **Authentication > Users > Add user**, crie o(s) usuário(s) que vão logar no app (email + senha). Não existe tela de cadastro no app — é intencional, para não expor um formulário de criação de conta publicamente.
4. **Obrigatório:** em **Authentication > Sign In / Providers**, desligue **Allow new users to sign up**. Sem tela de cadastro não basta: a API do Supabase aceita cadastro direto com a chave pública (que vai no JavaScript do site), e qualquer conta criada assim enxerga e pode apagar todos os dados.

### 2. Publicar o app (Vercel)

1. Faça um **fork** deste repositório (botão **Fork**, no topo da página). Fork, e não template: é o fork que deixa atualizar o app com um clique depois.
2. Em [vercel.com](https://vercel.com), **Add New > Project** e importe essa sua cópia.
3. Ainda na tela de importação, abra **Environment Variables** e cadastre estas **quatro**:

   | Variável | Onde achar no Supabase |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Settings > API > Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Settings > API > anon public |
   | `SUPABASE_SERVICE_ROLE_KEY` | Settings > API > service_role |
   | `SUPABASE_DB_URL` | Botão **Connect**, no topo do painel > **Session pooler**. Copie o endereço e troque `[YOUR-PASSWORD]` pela senha do banco |

   A `SUPABASE_DB_URL` é o que monta e atualiza o banco sozinho a cada publicação. Use o endereço do **Session pooler**: o de conexão direta não funciona a partir da Vercel.

   > A `service_role` ignora as regras de segurança do banco. Nunca coloque `NEXT_PUBLIC_` na frente dela e nunca publique esse valor em lugar nenhum.

4. **Deploy**. A primeira publicação já cria o banco inteiro. Ao terminar, acesse a URL que a Vercel gerou e entre com o usuário do passo 1.
5. **Links e códigos por e-mail.** No Supabase, em **Authentication > URL Configuration**, troque o **Site URL** pela URL do app e, em **Redirect URLs**, adicione `https://SEU-APP.vercel.app/**`. Sem isso, o link de "Esqueci minha senha" não volta para o app.
6. **Código por e-mail no login.** Em **Authentication > Emails > Templates > Magic Link**, troque o texto do e-mail por algo como `Seu código para entrar no Financeiro: {{ .Token }}`. Sem o `{{ .Token }}`, o e-mail traz só um link, que no iPhone abre no Safari em vez do app instalado.
7. **Envio de e-mail (só em alguns casos).** O envio gratuito padrão do Supabase só entrega para os e-mails da equipe do projeto no Supabase. Se você entra no app com o mesmo e-mail da sua conta Supabase, pule este passo. Se o login usa outro e-mail, ou se cada pessoa da família tem o seu, configure o envio pelo seu Gmail, de graça:
    1. Na sua conta Google, ative a verificação em duas etapas e crie uma **senha de app** em [myaccount.google.com/apppasswords](https://myaccount.google.com/apppasswords).
    2. No Supabase, em **Authentication > Emails > SMTP Settings**, ative o SMTP próprio e preencha: host `smtp.gmail.com`, porta `587`, usuário = seu Gmail, senha = a senha de app, remetente = seu Gmail.

Só isso. **Todo o resto é configurado dentro do app**, sem mexer em código nem em variável de ambiente.

### 3. Primeiro uso

O `schema.sql` cria a estrutura e quinze categorias comuns a toda casa (Aluguel, Energia, Água, Internet, Mercado…), que você renomeia ou apaga à vontade; não cria nenhum lançamento nem conta. Na primeira vez que você entra, o app abre um guia curto que passa por quem usa o app, a cor, as contas e cartões, as categorias, a IA e os lembretes, e termina no primeiro extrato. O guia não se pula: só segue depois de salvar quem usa o app, cadastrar uma conta ou cartão e ter uma categoria; a IA, os lembretes e o primeiro extrato são opcionais. Depois, tudo fica em **Configurações**:

- **Cartões & contas** — seus métodos de pagamento
- **Categorias & orçamento** — para onde vai o dinheiro e quanto pode ir
- **Membros da família** (aba Personalização) — os nomes do seletor "quem lançou"
- **Inteligência (IA)** — opcional: sua chave de IA, para as funções de IA dentro do app (veja [Inteligência artificial: opcional](#inteligência-artificial-opcional))
- **Personalização** — nome do sistema e logo, opcional
- **Contas internas** — opcional, evita que transferência entre suas próprias contas conte como receita

## Inteligência artificial: opcional

O app funciona inteiro sem IA. Ela só acrescenta facilidades, e há dois jeitos de usá-la. Dá para usar um, os dois ou nenhum.

**Sem IA nenhuma:** lançar à mão, importar extrato CSV ou OFX, cartões e faturas, contas a pagar com lembretes, orçamento, objetivos, saldo das contas e compras de supermercado digitadas. Na importação e ao lançar, o app ainda sugere a categoria pelo seu próprio histórico: o que você já classificou duas vezes do mesmo jeito ele repete sozinho.

**Chave de IA no app** (Configurações > Inteligência; [openrouter.ai](https://openrouter.ai/keys) tem modelos gratuitos). Liga as funções de IA dentro do Financeiro:

- sugestão de categoria para descrições novas;
- leitura de foto de comprovante, de cupom fiscal e de print de extrato;
- chat dentro do app, análise do mês no painel e busca por frase;
- sugestão de orçamento e de prioridade das categorias;
- aviso de possível lançamento duplicado na importação.

**Seu Claude ou ChatGPT como conector** (veja [Usar pelo Claude ou pelo ChatGPT](#usar-pelo-claude-ou-pelo-chatgpt-conector)). Não gasta chave no app: você conversa no app da IA, com o seu plano, e ela consulta e lança no Financeiro. Por ali também dá para mandar a foto de um comprovante e pedir para lançar. O que acontece dentro da tela do Financeiro, como as funções da lista acima, continua precisando da chave.

## Atualizar para uma versão mais nova

Atualizar é um clique, e nada dos seus dados se perde no caminho.

> **Seus dados estão no Supabase, não no código.** Transações, categorias, contas — tudo vive no seu banco. O código é descartável: dá para trocar por inteiro que seu histórico continua lá.

1. No GitHub, abra a sua cópia (o fork) e clique em **Sync fork → Update branch**.
2. Pronto. A Vercel publica a versão nova sozinha e, com a `SUPABASE_DB_URL` cadastrada, atualiza o banco junto.

Se a atualização do banco falhar, a publicação para e **a versão anterior continua no ar**, sem nada alterado no banco. O motivo aparece na Vercel, em **Deployments**, no registro da publicação.

**Sem a `SUPABASE_DB_URL`:** depois do Sync fork, abra o **SQL Editor** do Supabase, cole o [`schema.sql`](./schema.sql) atualizado e execute. Ele cria o que falta e não apaga nada que já existe. Pular esse passo faz o app novo procurar campos que o banco ainda não tem.

**Instalou com o botão "Use this template"** (instruções antigas)? Sua cópia não tem o botão Sync fork. Faça um fork agora e, na Vercel, aponte o projeto para ele em **Settings → Git**: as variáveis e os dados continuam os mesmos. Se você editou o código e quer manter as mudanças, traga a versão nova pelo terminal:

```bash
git remote add original https://github.com/mecainteligencia/meca-finance.git
git fetch original
git merge original/main --allow-unrelated-histories
```

### Como saber quando sai novidade

O próprio app avisa: quando sai uma versão nova, aparece uma faixa no topo com o link para este passo a passo. Se o seu banco ficar para trás, a faixa pede para rodar o `schema.sql` de novo.

Se preferir também por e-mail, no topo desta página clique em **Watch → Custom → Releases**.

## Configurações avançadas (opcionais)

Nada aqui é necessário para usar o app no dia a dia.

### Referência: todas as variáveis de ambiente

A regra é simples: **na Vercel vai só o que não dá para configurar dentro do app.** São as quatro do passo 2:

| Variável | Precisa? |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | **Sim** |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **Sim** |
| `SUPABASE_SERVICE_ROLE_KEY` | **Sim** |
| `SUPABASE_DB_URL` | Recomendada. Sem ela, o `schema.sql` é rodado à mão a cada atualização |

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

Não precisa gerar nada à mão. Em **Configurações → Notificações**, o botão **Ativar notificações neste aparelho** cria as chaves na primeira vez e salva no seu banco. Depois, **Enviar notificação de teste** confirma na hora que o aviso chega naquele aparelho.

As chaves são criadas pelo seu próprio app, no seu servidor da Vercel, e a chave secreta **nunca passa pelo navegador** nem por serviço de terceiros. É por isso que não recomendo os sites que geram chaves VAPID online: neles a chave secreta é criada no servidor de outra pessoa.

### Rodar no seu computador

Só faz sentido se você quiser **modificar o código**. Para apenas usar o sistema, o deploy na Vercel acima já basta — o `.env.local` existe exclusivamente para desenvolvimento local, e não é usado pela Vercel (lá as variáveis ficam no painel do projeto).

```bash
npm install
cp .env.local.example .env.local   # preencha as 3 primeiras variáveis do passo 2
npm run dev
```

Acesse `http://localhost:3000`.

### Esconder a chave de IA do navegador

Configure a IA pela tela **Configurações > Inteligência (IA)** — é o caminho normal e o recomendado.

O detalhe que essa seção existe para resolver: a chave fica salva no banco, e qualquer pessoa logada no seu app consegue lê-la pelo navegador. Numa instância familiar isso não é problema (quem entra já é da casa). Se ainda assim você preferir que a chave não seja legível, dá para mantê-la só no servidor, cadastrando `AI_API_KEY` nas variáveis da Vercel.

Nesse caso, atenção: passa a ser **tudo ou nada**. Existindo `AI_API_KEY` no ambiente, o app ignora por completo o que estiver salvo no banco e exige as outras três também como variáveis — `AI_BASE_URL`, `AI_MODEL` e `AI_MODEL_VISAO`. Esquecer o `AI_MODEL_VISAO` faz a leitura de fotos cair no modelo de texto e falhar, se ele não entender imagens.

### Lembretes de conta a vencer

Não precisa configurar nada. O `schema.sql` já cria um agendamento no próprio Supabase que chama o app duas vezes por dia, às 9h e às 21h, de graça. Em **Configurações → Notificações** você escolhe receber de manhã ou à noite; é no máximo um lembrete por dia de cada tipo.

O endereço que o agendamento chama é gravado pelo próprio app na primeira vez que alguém o abre. Ele aparece em **Configurações → Notificações**, com um botão para corrigir se você trocar de domínio.

Essas chamadas também mantêm o projeto ativo: o Supabase gratuito pausa projetos que ficam uma semana sem uso.

Na primeira semana depois da instalação, o app mostra no topo um convite para ativar os lembretes em cada aparelho que ainda não ativou.

### Sincronização automática via Open Finance (Meu Pluggy — gratuito)

Para puxar automaticamente entradas, gastos, saldos e faturas de cartão de crédito sem pagar mensalidade, o app suporta a conta pessoal gratuita do **[Meu Pluggy](https://meu.pluggy.ai)** (Open Finance regulamentado pelo Banco Central, somente leitura — até 5 bancos por CPF, com suporte a até 2 titulares para casais):

1. Crie sua conta gratuita em [meu.pluggy.ai](https://meu.pluggy.ai) e conecte seus bancos via Open Finance.
2. Entre em [dashboard.pluggy.ai](https://dashboard.pluggy.ai) com o mesmo login, crie uma aplicação em **Applications** e gere o **Client ID** e o **Client Secret**.
3. Em **Customization → Connectors → Personal → Direct Connectors**, ative o conector **MeuPluggy**. *(Conecte seus bancos ainda durante os 15 dias iniciais do dashboard; depois disso, o acesso pessoal pelo conector MeuPluggy continua gratuito).*
4. Em **Applications → sua app → Ir para Demo**, conecte via **MeuPluggy** e copie o **Item ID** de cada banco no menu `···`.
5. No Financeiro, abra **Configurações → Open Finance**, cole o **Client ID**, o **Client Secret** e os **Item IDs**, vincule cada conta/cartão descoberto ao método correspondente do app e defina a data inicial de importação.

A sincronização pode rodar de três formas (todas gratuitas): pelo botão **Sincronizar agora**, automaticamente **2x por dia (08h e 20h)** via `pg_cron` do Supabase, ou por **Webhook** (`https://SEU-APP.vercel.app/api/webhooks/pluggy`) configurado no painel da Pluggy com o *Webhook Signing Secret* (cole o segredo completo, com o prefixo `whsec_`). Compras no cartão aparecem no dia seguinte, ainda com a fatura aberta, e são atualizadas quando a fatura fecha. A autorização do Meu Pluggy vale 1 ano: o app avisa 15 dias antes de vencer.

Se preferir manter as chaves da Pluggy fora do banco, cadastre `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET` e `PLUGGY_WEBHOOK_SECRET` (e opcionalmente sufixo `_2` para o segundo titular) nas variáveis de ambiente da Vercel.

### Usar pelo Claude ou pelo ChatGPT (conector)

O Financeiro pode virar um conector dentro do Claude, do ChatGPT ou de outra IA que aceite conectores MCP. Depois de ligado, você escreve no app da IA coisas como "lança 45 reais de farmácia no Nubank" ou "quanto gastei com mercado este mês?", e ela consulta e lança no Financeiro usando o seu plano dela. O app não gasta chave de IA nenhuma com isso.

O que a IA consegue fazer: ver contas, categorias e membros; ver o resumo de um mês; listar transações; somar os gastos por lugar; ver o saldo, as contas a pagar e a previsão dos próximos meses; e lançar um gasto ou uma receita. Ela não apaga nem edita nada.

**Uma vez, no Supabase** (**Authentication > OAuth Server**):

1. Ligue o servidor OAuth (**Enable the Supabase OAuth Server**).
2. Em **Site URL**, confira o endereço do seu app (ex.: `https://seu-app.vercel.app`).
3. Em **Authorization Path**, escreva `/oauth/consent`.
4. Ligue **Allow Dynamic OAuth Apps** e confirme o aviso. É o que deixa o Claude e o ChatGPT se cadastrarem sozinhos. Ninguém entra só por isso: cada conexão passa pelo seu login e por uma tela em que você aperta **Permitir** e vê para qual site o acesso vai.

**Em cada IA**, adicione um conector personalizado com o endereço `https://seu-app.vercel.app/api/mcp`:

- **Claude:** Configurações > Conectores > Adicionar conector personalizado.
- **ChatGPT:** Configurações > Apps e Conectores (pode ser preciso ligar o Modo desenvolvedor em Configurações avançadas).

A IA abre a tela de login do Financeiro e depois a de autorização. Confira se o endereço mostrado é o da IA (claude.ai, chatgpt.com) e aperte **Permitir**.

O que a IA pode fazer pelo conector é limitado pelo próprio banco, não só pelas ferramentas:

- Ela lê contas e saldos, categorias, lançamentos, receitas recorrentes, contas a pagar e os nomes das contas internas.
- Ela lança transações.
- Ela pode desfazer o que ela mesma lançou nas últimas 24 horas.
- Ela não altera nem apaga mais nada, e não lê as chaves guardadas nas Configurações.

Antes de lançar, a ferramenta recusa e devolve à IA para perguntar a você quando:

- o valor passa de R$ 50.000;
- a data não existe ou cai a mais de 400 dias atrás ou a mais de 31 dias à frente;
- já existe um lançamento parecido (mesmo valor, nome parecido, até 3 dias de diferença).

Os planos que aceitam conectores próprios mudam com frequência. Em dezembro de 2026, o Claude aceitava no plano gratuito (um conector) e nos pagos. No ChatGPT, alguns planos individuais só deixavam o conector ler, sem lançar. Confira na ajuda de cada serviço.

Para desligar uma IA, remova o conector nela. A autorização também pode ser revogada no Supabase, em **Authentication > OAuth Apps**.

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

### Preciso configurar o envio de e-mail (SMTP)?

Só se alguém entrar no app com um e-mail que não é o da conta Supabase. O e-mail é usado em duas coisas: o "Esqueci minha senha" e o "Entrar com código por e-mail". O envio padrão do Supabase só entrega para quem faz parte da equipe do projeto, e poucos e-mails por hora.

- Você entra com o mesmo e-mail da conta Supabase: não precisa configurar nada.
- O login usa outro e-mail, ou a família tem um login por pessoa: configure o Gmail (passo 7 da instalação). Outra saída é convidar esses e-mails para a equipe do projeto no Supabase.

A senha continua funcionando sem e-mail nenhum. O código por e-mail é uma opção a mais, não substitui a senha.

### Perdi o celular com o código da verificação em duas etapas. Como entro?

Quem ativou a verificação em **Configurações > Segurança** precisa do código do app autenticador para entrar, e nem o link de "Esqueci minha senha" dispensa o código. Se o celular se perdeu, desligue a verificação pelo Supabase: abra **SQL Editor**, troque o e-mail abaixo pelo do login e rode:

```sql
delete from auth.mfa_factors
where user_id = (select id from auth.users where email = 'seu@email.com');
```

Depois disso, só a senha basta. Entre e ative de novo com o celular novo.

> Para não depender disso: se o casal divide um login, escaneiem o código QR nos dois celulares na hora de ativar.

## Licença

MIT — veja [LICENSE](./LICENSE). Você pode usar e adaptar o sistema livremente, inclusive para a sua família ou o seu trabalho, mantendo o aviso de copyright original.
