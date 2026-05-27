# 🛒 FRPJSTORE.BR — Backend

Servidor Node.js para integração com **Mercado Pago** e **Google Sheets**.

---

## 📋 O que esse servidor faz

- Recebe pedidos do seu catálogo
- Cria preferência de pagamento no Mercado Pago (Pix, Cartão, Boleto)
- Redireciona o cliente para pagar
- Recebe confirmação do MP quando o pagamento é feito
- Registra tudo automaticamente na sua planilha Google Sheets

---

## 🚀 PASSO A PASSO — Do zero ao online

### ETAPA 1 — Criar conta no Vercel

1. Acesse [vercel.com](https://vercel.com) e clique em **Sign Up**
2. Escolha **Continue with GitHub** (faz login com sua conta do GitHub)
3. Pronto, conta criada!

---

### ETAPA 2 — Criar repositório no GitHub

1. Acesse [github.com](https://github.com) e clique em **New repository**
2. Nome: `frpjstore-backend`
3. Marque como **Private** (importante! não deixar público)
4. Clique em **Create repository**
5. Suba os arquivos desta pasta para o repositório

---

### ETAPA 3 — Pegar seu Access Token do Mercado Pago

1. Acesse [mercadopago.com.br/developers/panel](https://www.mercadopago.com.br/developers/panel)
2. Clique em **Suas integrações** → **Criar aplicativo**
3. Nome: `FRPJSTORE`, Modelo: **Checkout Pro**, Produto: **Pagamentos online**
4. Após criar, vá em **Credenciais de produção**
5. Copie o **Access Token** (começa com `APP_USR-...`)

> ⚠️ Nunca compartilhe esse token com ninguém!

---

### ETAPA 4 — Configurar Google Sheets

#### 4.1 — Criar a planilha

1. Acesse [sheets.google.com](https://sheets.google.com)
2. Crie uma nova planilha e nomeie como `FRPJSTORE - Pedidos`
3. Copie o **ID** da URL:
   ```
   https://docs.google.com/spreadsheets/d/  ESTE_TRECHO_AQUI  /edit
   ```

#### 4.2 — Criar conta de serviço Google

1. Acesse [console.cloud.google.com](https://console.cloud.google.com)
2. Crie um novo projeto: **FRPJSTORE**
3. No menu, vá em **APIs e Serviços** → **Biblioteca**
4. Procure **Google Sheets API** e clique em **Ativar**
5. Vá em **APIs e Serviços** → **Credenciais**
6. Clique em **Criar credenciais** → **Conta de serviço**
7. Nome: `frpjstore-sheets`, clique em **Criar e continuar** → **Concluído**
8. Clique na conta de serviço criada → aba **Chaves**
9. Clique em **Adicionar chave** → **Criar nova chave** → **JSON**
10. Baixe o arquivo JSON

#### 4.3 — Compartilhar a planilha com a conta de serviço

1. Abra o arquivo JSON baixado
2. Copie o campo `"client_email"` (algo como `frpjstore-sheets@projeto.iam.gserviceaccount.com`)
3. Abra sua planilha do Google Sheets
4. Clique em **Compartilhar**
5. Cole o email da conta de serviço e dê permissão de **Editor**

#### 4.4 — Converter o JSON para uma linha só

No terminal (ou use um conversor online):
```bash
cat sua-chave.json | tr -d '\n'
```
Isso transforma o JSON em uma linha só (necessário para a variável de ambiente).

---

### ETAPA 5 — Hospedar no Vercel

1. No Vercel, clique em **Add New Project**
2. Importe o repositório `frpjstore-backend` do GitHub
3. Clique em **Deploy** (vai falhar, isso é normal — ainda falta configurar as variáveis)

#### 5.1 — Configurar variáveis de ambiente no Vercel

1. No painel do projeto, vá em **Settings** → **Environment Variables**
2. Adicione uma por uma:

| Nome | Valor |
|------|-------|
| `MP_ACCESS_TOKEN` | Seu Access Token do Mercado Pago |
| `SITE_URL` | `https://seuusuario.github.io/frpjstore` |
| `GOOGLE_SHEET_ID` | ID da sua planilha |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Conteúdo do JSON em uma linha |

3. Após adicionar todas, vá em **Deployments** e clique em **Redeploy**

#### 5.2 — Copiar a URL do seu servidor

Após o deploy, você terá uma URL assim:
```
https://frpjstore-backend.vercel.app
```

Guarde essa URL — você vai precisar dela no próximo passo.

---

### ETAPA 6 — Conectar o catálogo ao backend

No seu arquivo `catalogo-frpjstore.html`, localize a linha:
```javascript
const BACKEND_URL = 'https://SUA-URL-AQUI.vercel.app';
```
E substitua pela URL do seu Vercel.

---

### ETAPA 7 — Configurar webhook no Mercado Pago

1. Acesse [mercadopago.com.br/developers/panel](https://www.mercadopago.com.br/developers/panel)
2. Vá em sua aplicação → **Webhooks**
3. Clique em **Configurar notificações**
4. URL: `https://frpjstore-backend.vercel.app/webhook`
5. Eventos: marque **Pagamentos**
6. Salve

---

## ✅ Testando

Após tudo configurado, acesse:
```
https://frpjstore-backend.vercel.app/
```
Deve retornar:
```json
{ "status": "ok", "app": "FRPJSTORE.BR Backend" }
```

---

## 📊 Estrutura da planilha gerada

A planilha `Pedidos` será criada automaticamente com estas colunas:

| 🆔 Pedido | 📦 Status | 👕 Produto | 📏 Tamanho | 💰 Valor | 👤 Cliente | 📧 Email | 📱 Telefone | 📍 Endereço | 🕐 Data | 💳 Pagamento | 🔑 ID MP |

---

## 🆘 Suporte

Dúvidas? Fale no WhatsApp da FRPJSTORE.BR!
