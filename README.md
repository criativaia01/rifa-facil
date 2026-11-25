# Rifa Fácil

Sistema completo de rifas online com:

- **Dois jeitos de receber o Pix:**
  - **Direto na sua conta, em qualquer banco** (Inter, Nubank, Caixa…), só com a chave Pix, sem CNPJ e sem cadastro em nada. O site gera o QR Code e o Copia e Cola com o valor certo, o comprador manda o comprovante no WhatsApp e você aprova no painel com um toque.
  - **Mercado Pago automático**: o pagamento é confirmado sozinho.
- **Escolha de títulos** com botões de pacote (+10, +50…), botões + e − e total calculado na hora.
- **Reserva de números**: os números ficam reservados até o Pix ser pago e voltam a ficar livres se o tempo acabar.
- **Roleta instantânea**: a cada X títulos comprados, o cliente ganha um giro com prêmios e chances que você define.
- **Títulos premiados**: números que dão prêmio na hora para quem comprar.
- **Números grátis**: links promocionais em que cada telefone resgata números sem pagar.
- **WhatsApp**: botão flutuante, gerador de link para qualquer número e atalho para falar com cada comprador.
- **Painel do dono**: campanhas, fotos, pedidos, sorteio, aparência (logo e cores) e configurações. Funciona no celular.
- **Páginas públicas**: campanhas, meus títulos, ganhadores e "Como funciona" (passo a passo de cadastro e pagamento, com perguntas frequentes).
- **Regularização**: termos de uso, política de privacidade (LGPD), reembolso e cookies já prontos, aviso de cookies, aceite dos termos e confirmação de maioridade na compra, dados do responsável no rodapé e recursos de acessibilidade (navegação por teclado, textos alternativos, contraste).
- **Modo de teste**: Pix simulado para testar tudo sem cobrar ninguém, com um botão para apagar as compras de teste depois.

Não precisa instalar nada para rodar: o projeto não usa bibliotecas externas.

> ⚖️ **Aviso legal:** no Brasil, sorteios e rifas pagas precisam de autorização do
> Ministério da Fazenda (Lei 5.768/1971). Antes de vender rifas com dinheiro de verdade, confirme
> com um advogado se a operação está regularizada. Quem usa o sistema é responsável por isso.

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

4. Clique em **Deploy**. Em cerca de 1 minuto o site estará no ar num endereço `seu-projeto.vercel.app`.

### 4. Configurar o site

1. Acesse `https://seu-site/admin` e entre com a senha `ADMIN_PASSWORD`.
2. Em **Ajustes**: nome, logo, cores e WhatsApp. Em **Como você quer receber**, escolha **Pix direto na minha conta** (cadastre a chave Pix e use **Gerar Pix de teste** para conferir) ou **Mercado Pago** (cole o Access Token).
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
npm run dev
```

Abra <http://localhost:3000>. O painel fica em <http://localhost:3000/admin> com a senha `admin123`.

No modo de teste, os dados ficam no arquivo `data/dev-db.json` e o Pix é **simulado**: na tela de pagamento aparece o botão "Simular pagamento".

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
lib/services.js       → regras: reserva, pagamento, roleta, grátis, sorteio
lib/mercadopago.js    → Pix pelo Mercado Pago
lib/db-supabase.js    → banco Supabase
lib/db-memory.js      → banco local para testes
lib/storage.js        → envio de fotos
lib/auth.js           → login do painel
public/               → páginas do site (HTML, CSS, JS)
public/admin/         → painel do dono
supabase/schema.sql   → criação das tabelas
dev-server.js         → servidor para testar no computador
tests/smoke.mjs       → teste automático
```

## Como funciona o pagamento

1. O cliente escolhe a quantidade, informa nome e telefone e clica em **Concluir reserva**.
2. O sistema reserva números aleatórios e gera o Pix no Mercado Pago.
3. Quando o Pix é pago, o Mercado Pago avisa o site (`/api/webhook/mercadopago`). A página do pedido também confere sozinha a cada 5 segundos.
4. Os números passam a "pagos" e o cliente vê tudo em **Meus títulos**.
5. Se o Pix não for pago no prazo (padrão: 15 minutos), os números voltam a ficar livres.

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
