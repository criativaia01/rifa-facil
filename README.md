# Rifa Fácil

Sistema completo de rifas online com:

- **Dois jeitos de receber o Pix:**
  - **Direto na sua conta, em qualquer banco** (Inter, Nubank, Caixa…), só com a chave Pix, sem CNPJ e sem cadastro em nada. O site gera o QR Code e o Copia e Cola com o valor certo; você confere o extrato e aprova o pedido no painel com um toque.
  - **Mercado Pago automático**: o pagamento é confirmado sozinho.
- **Escolha de títulos** com botões de pacote (+10, +50…), botões + e − e total calculado na hora.
- **Números sorteados no pagamento**: os números do comprador são sorteados só quando o Pix é confirmado, então ninguém trava números sem pagar. Se acabarem antes, o pedido fica marcado para reembolso.
- **Roleta instantânea**: a cada X títulos comprados, o cliente ganha um giro com prêmios e chances que você define.
- **Títulos premiados**: números que dão prêmio na hora para quem comprar.
- **Números grátis**: links promocionais em que cada telefone resgata números sem pagar.
- **WhatsApp**: botão flutuante, gerador de link para qualquer número e atalho para falar com cada comprador.
- **Painel do dono**: campanhas, fotos, pedidos, sorteio, aparência (logo e cores) e configurações. No celular as abas ficam numa barra fixa embaixo.
- **Cores inteligentes**: escolha qualquer cor principal e de fundo; o site calcula sozinho o tom dos textos, botões e caixas para manter o contraste mínimo de acessibilidade (WCAG) e vira tema escuro quando o fundo é escuro. O painel mostra uma prévia ao vivo e explica o que foi ajustado.
- **Visual profissional**: ícones SVG próprios (sem emojis) e layout pensado primeiro para o celular.
- **Páginas públicas**: campanhas, meus títulos, ganhadores e "Como funciona" (passo a passo de cadastro e pagamento, com perguntas frequentes).
- **Regularização**: regulamento, termos de uso, política de privacidade (LGPD), reembolso e cookies já prontos e com a base legal citada (Lei 5.768/71, Decreto 70.951/72, CDC, Decreto 7.962/13, LGPD, Marco Civil, ECA e Código Civil). Os dados do responsável, endereço, número da autorização e encarregado de dados são preenchidos no painel e entram sozinhos nos textos. Também há aviso de cookies, aceite dos termos e confirmação de maioridade na compra, dados do responsável no rodapé e recursos de acessibilidade (navegação por teclado, textos alternativos, contraste).
- **Modo de teste**: Pix simulado para testar tudo sem cobrar ninguém, com um botão para apagar as compras de teste depois.

O projeto usa SQLite local para desenvolvimento e Supabase para hospedagem. As dependências são instaladas com `npm install`.

> **Aviso legal:** no Brasil, sorteios e rifas pagas precisam de autorização prévia do
> Ministério da Fazenda (Lei 5.768/1971, art. 4º). Sem ela, a operação é proibida (art. 12) e pode
> configurar contravenção penal (Decreto-Lei 3.688/1941, art. 51). Os textos legais prontos são uma
> base: peça a um advogado para revisar antes de vender. Quem usa o sistema é responsável por isso.

---

## Colocar o site no ar (passo a passo)

Você vai usar três serviços com plano gratuito: **GitHub** (guarda o código), **Supabase** (banco de dados e fotos) e **Vercel** (hospedagem).

### 1. Banco de dados (Supabase)

1. Crie uma conta em <https://supabase.com> e clique em **New project**. Anote a senha do banco.
2. No menu da esquerda, abra **SQL Editor** → **New query**.
3. Abra o arquivo `supabase/schema.sql` deste projeto, copie tudo, cole no editor e clique em **Run**.
4. Vá em **Project Settings** → **API** (ou **Data API** / **API Keys**) e copie:
   - **Project URL** (ex.: `https://abcd.supabase.co`)
   - a chave **service_role** (secreta; não compartilhe)

### 2. Código no GitHub

1. Crie uma conta em <https://github.com> e clique em **New repository** (pode ser privado).
2. Envie os arquivos deste projeto para o repositório. Pelo site do GitHub, use **Add file → Upload files** e arraste a pasta.

### 3. Hospedagem (Vercel)

1. Crie uma conta em <https://vercel.com> entrando com o GitHub.
2. Clique em **Add New → Project** e escolha o repositório.
3. Antes de clicar em **Deploy**, abra **Environment Variables** e adicione:

| Nome | Valor |
|---|---|
| `SUPABASE_URL` | Project URL do Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | chave service_role do Supabase |
| `ADMIN_PASSWORD` | a senha do painel do dono (escolha uma forte) |
| `MP_WEBHOOK_SECRET` | *(recomendada, se usar Mercado Pago)* assinatura secreta do webhook, em Suas integrações → sua aplicação → Webhooks. Recusa avisos falsos ou com mais de 10 minutos. Sem ela o site funciona, porque cada pagamento é conferido direto na API do Mercado Pago. |
| `SESSION_SECRET` | *(opcional)* segredo extra das sessões do painel |

A lista completa, com explicações, está em `.env.example`.

4. Clique em **Deploy**. Em cerca de 1 minuto o site estará no ar num endereço `seu-projeto.vercel.app`.

### 4. Configurar o site

1. Acesse `https://seu-site/admin` e entre com a senha `ADMIN_PASSWORD`.
2. Em **Ajustes**: nome, logo, cores e WhatsApp. Em **Dados do responsável**, preencha nome ou razão social, CPF/CNPJ, endereço, e-mail, número da autorização e encarregado de dados (o Início avisa enquanto faltar algum). Em **Como você quer receber**, escolha **Pix direto na minha conta** (cadastre a chave Pix e use **Gerar Pix de teste** para conferir) ou **Mercado Pago** (cole o Access Token).
   - Se escolher o Mercado Pago: **Seu negócio → Configurações → Credenciais** ou <https://www.mercadopago.com.br/developers/panel> → sua aplicação → **Credenciais de produção** → **Access Token** (começa com `APP_USR-`).
   - A conta precisa ter uma **chave Pix cadastrada**.
3. Em **Campanhas → Nova campanha**: fotos, título, preço, quantidade de números, pacotes, roleta e títulos premiados. Mude o status para **Ativa**.
4. Em **Grátis**: crie links de números grátis e compartilhe.
5. Para testar sem cobrar: **Ajustes → Modo de teste**. Depois de testar, desligue o modo e clique em **Apagar compras de teste**.

### 5. Domínio próprio (opcional)

Na Vercel: **Project → Settings → Domains → Add**, digite seu domínio (ex.: `minharifa.com.br`) e siga as instruções de DNS.

---

## Testar no computador

Precisa ter o [Node.js](https://nodejs.org) 18 ou mais novo.

```bash
npm install
npm run dev
```

Abra <http://localhost:3000>. O painel fica em <http://localhost:3000/admin>. Sem `ADMIN_PASSWORD`, a senha inicial é `admin123` (se você já trocou pelo painel, vale a nova).

Sem Supabase configurado, os dados locais ficam em `data/rifa.sqlite` (SQLite) e o Pix é simulado. Se as variáveis do Supabase estiverem no `.env`, use `DB_DRIVER=sqlite` para forçar o banco local. O driver `memory` fica reservado para testes rápidos; a suíte roda também contra SQLite.

O `better-sqlite3` é uma dependência opcional: só é usado no computador. Na Vercel ele fica fora do pacote da função (`vercel.json → functions.excludeFiles`), e se a instalação dele falhar o deploy segue normalmente.

Para testar com o Supabase de verdade, copie `.env.example` para `.env` e preencha os valores.

Teste automático das regras principais (compra, Pix, roleta, números grátis, sorteio):

```bash
npm test
```

---

## Vender para clientes

Cada cliente recebe **uma cópia própria**:

1. Para cada cliente, crie um repositório novo com este código (no GitHub, marque o seu repositório como **Template repository** em Settings para gerar cópias com um clique).
2. Faça os passos 1 a 4 com as contas do cliente (Supabase, Vercel e Mercado Pago **dele**). Assim o dinheiro cai direto na conta do cliente.
3. Entregue o link do site e do painel (`/admin`) com a senha.

O cliente troca logo, cores, fotos, textos e WhatsApp sozinho pelo painel, sem mexer em código.

---

## Estrutura do projeto

```
api/index.js          → entrada da API na Vercel
lib/router.js         → todas as rotas da API
lib/services.js       → regras: pedidos, pagamento, roleta, grátis, sorteio
lib/mercadopago.js    → Pix pelo Mercado Pago
lib/db-supabase.js    → banco Supabase
lib/db-sqlite.js      → banco local padrão (SQLite)
lib/db-memory.js      → banco em memória para testes rápidos
lib/storage.js        → envio de fotos
lib/auth.js           → login do painel
public/               → páginas do site (HTML, CSS, JS)
public/admin/         → painel do dono
supabase/schema.sql   → criação das tabelas
dev-server.js         → servidor para testar no computador
tests/smoke.mjs       → teste automático
tests/sqlite.mjs      → mesmo teste contra SQLite
scripts/              → código de recuperação de senha
```

## Como funciona o pagamento

1. O cliente escolhe a quantidade, informa nome e telefone e clica em **Gerar Pix**.
2. O sistema gera o Pix (Mercado Pago ou direto na sua chave), com prazo para pagar.
3. No Mercado Pago, quando o Pix é pago, o site recebe o aviso (`/api/webhook/mercadopago`), consulta o pagamento na API e confere valor, moeda e pedido antes de aprovar. A página do pedido também confere sozinha a cada 5 segundos. No Pix direto, você aprova no painel.
4. Só então os números são sorteados, e o cliente vê tudo em **Meus títulos**.
5. Se o Pix não for pago no prazo (padrão: 15 minutos), o pedido expira.

Pelo painel também dá para **aprovar manualmente** um pedido (por exemplo, se o cliente pagou por fora).

## Sorteio

Na página de edição da campanha, em **Realizar sorteio**:

- Digite o número sorteado (por exemplo, pela Loteria Federal). Se esse número não foi vendido, vale o vendido mais próximo.
- Ou clique em **Sortear automaticamente**.

O ganhador aparece na página da campanha e em **Ganhadores**, e você pode avisá-lo pelo WhatsApp com um clique.

## Senha do painel

- **Trocar:** Painel → Ajustes → **Senha do painel**.
- **Esqueceu?** Quem instalou o site gera um código de recuperação de uso único:
  ```bash
  node scripts/codigo-recuperacao.mjs 60   # válido por 60 minutos
  ```
  Envie as mudanças para o GitHub (a Vercel publica sozinha) e passe o código ao dono. No /admin ele toca em **Esqueci a senha**, digita o código e cria uma senha nova.
- Depois de 10 tentativas erradas, o login fica bloqueado por 15 minutos.

## Segurança contra robôs

- **Campo isca:** os formulários (compra, números grátis, Meus títulos e login) têm um campo invisível. Robô que preenche recebe uma resposta falsa de sucesso e o IP é registrado.
- **Tempo mínimo:** cada formulário recebe um token assinado com a hora em que a página abriu. Envio sem token, com token adulterado ou em menos de 2,5 segundos é recusado.
- **Rotas armadilha:** `/wp-admin`, `/wp-login.php`, `/.env`, `/.git`, `/phpmyadmin` e outras (lista em `vercel.json` e `lib/security.js`), além de um caminho proibido no `robots.txt`. O `/.env` falso traz uma senha isca: quem tentar entrar no painel com ela é bloqueado.
- **Bloqueio:** quem cai numa armadilha fica 24 h bloqueado no resgate de números grátis e com só 3 tentativas por dia no login do painel. Compras nunca são bloqueadas por IP (muitos clientes de celular dividem o mesmo IP).
- **Login:** limite de 10 senhas erradas a cada 15 minutos **por IP** (ninguém consegue travar o login do dono errando de propósito).
- **Meus títulos:** até 20 consultas a cada 10 minutos por IP; a página do pedido mostra só o primeiro nome e a inicial do sobrenome.
- **Painel → Segurança:** IPs bloqueados (com botão de desbloquear) e os últimos registros. Os registros ficam guardados por 6 meses (Marco Civil, art. 15).

Ao atualizar um site que já está no ar, rode de novo o `supabase/schema.sql` no SQL Editor do Supabase para criar a tabela `security_events`.
