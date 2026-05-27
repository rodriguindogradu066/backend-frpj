// ══════════════════════════════════════════════════════
//  FRPJSTORE.BR — Servidor Backend
//  Mercado Pago Checkout Pro + Google Sheets
// ══════════════════════════════════════════════════════

require('dotenv').config();
const express    = require('express');
const cors       = require('cors');
const { MercadoPagoConfig, Preference, Payment } = require('mercadopago');
const { google } = require('googleapis');

const app = express();

// ── MIDDLEWARES ──────────────────────────────────────
app.use(express.json());
app.use(cors({
  origin: [
    process.env.SITE_URL,
    'http://localhost:3000',
    'http://127.0.0.1:5500',
    /\.github\.io$/,       // qualquer github pages
    /\.vercel\.app$/       // qualquer vercel
  ],
  credentials: true
}));

// ── MERCADO PAGO CONFIG ──────────────────────────────
const mpClient = new MercadoPagoConfig({
  accessToken: process.env.MP_ACCESS_TOKEN,
  options: { timeout: 5000 }
});
const preference = new Preference(mpClient);
const payment    = new Payment(mpClient);

// ── GOOGLE SHEETS CONFIG ─────────────────────────────
function getSheetsClient() {
  const credentials = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes: ['https://www.googleapis.com/auth/spreadsheets']
  });
  return google.sheets({ version: 'v4', auth });
}

// ── HELPERS ──────────────────────────────────────────
function formatDate(date = new Date()) {
  return date.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

function gerarId() {
  return 'FRP' + Date.now().toString(36).toUpperCase();
}

// ── ROTAS ────────────────────────────────────────────

// Health check
app.get('/', (req, res) => {
  res.json({ status: 'ok', app: 'FRPJSTORE.BR Backend', version: '1.0.0' });
});

// ─────────────────────────────────────────────────────
//  POST /criar-preferencia
//  Recebe: { produto, tamanho, cliente }
//  Retorna: { init_point } (URL do MP para redirecionar)
// ─────────────────────────────────────────────────────
app.post('/criar-preferencia', async (req, res) => {
  try {
    const { produto, tamanho, cliente } = req.body;

    if (!produto || !tamanho || !cliente) {
      return res.status(400).json({ erro: 'Dados incompletos.' });
    }

    const pedidoId = gerarId();
    const siteUrl  = process.env.SITE_URL || 'https://frpjstore.github.io';

    const prefData = {
      external_reference: pedidoId,

      items: [{
        id:          String(produto.id),
        title:       produto.nome,
        description: `Camiseta ${produto.nome} — Tamanho ${tamanho}`,
        picture_url: produto.imagemUrl || '',
        category_id: 'fashion',
        quantity:    1,
        currency_id: 'BRL',
        unit_price:  Number(produto.preco)
      }],

      payer: {
        name:  cliente.nome.split(' ')[0],
        surname: cliente.nome.split(' ').slice(1).join(' ') || '',
        email: cliente.email,
        phone: { area_code: cliente.telefone?.slice(0,2) || '63', number: cliente.telefone?.slice(2) || '' }
      },

      payment_methods: {
        excluded_payment_types: [],
        installments: 12          // até 12x no cartão
      },

      back_urls: {
        success: `${siteUrl}/sucesso.html?pedido=${pedidoId}`,
        failure: `${siteUrl}/falha.html?pedido=${pedidoId}`,
        pending: `${siteUrl}/pendente.html?pedido=${pedidoId}`
      },
      auto_return: 'approved',

      notification_url: `${process.env.VERCEL_URL ? 'https://' + process.env.VERCEL_URL : siteUrl}/webhook`,

      metadata: {
        pedido_id: pedidoId,
        tamanho,
        cliente_nome:     cliente.nome,
        cliente_email:    cliente.email,
        cliente_telefone: cliente.telefone,
        cliente_cep:      cliente.cep,
        cliente_endereco: cliente.endereco
      }
    };

    const resp = await preference.create({ body: prefData });

    // Salva pedido na planilha como "Aguardando"
    await salvarPedido({
      pedidoId,
      status:   'AGUARDANDO_PAGAMENTO',
      produto:  produto.nome,
      tamanho,
      preco:    produto.preco,
      cliente
    });

    res.json({
      pedido_id:  pedidoId,
      init_point: resp.init_point,            // produção
      sandbox_init_point: resp.sandbox_init_point  // testes
    });

  } catch (err) {
    console.error('Erro ao criar preferência:', err);
    res.status(500).json({ erro: 'Erro interno ao criar preferência de pagamento.' });
  }
});

// ─────────────────────────────────────────────────────
//  POST /webhook
//  Mercado Pago notifica quando o pagamento muda de status
// ─────────────────────────────────────────────────────
app.post('/webhook', async (req, res) => {
  try {
    const { type, data } = req.body;

    if (type === 'payment') {
      const paymentId = data?.id;
      if (!paymentId) return res.sendStatus(200);

      const pay = await payment.get({ id: paymentId });

      const statusMap = {
        approved:    'PAGO ✅',
        pending:     'PENDENTE ⏳',
        in_process:  'PROCESSANDO 🔄',
        rejected:    'RECUSADO ❌',
        cancelled:   'CANCELADO 🚫',
        refunded:    'REEMBOLSADO 💸',
      };

      const status    = statusMap[pay.status] || pay.status.toUpperCase();
      const pedidoId  = pay.external_reference;
      const payMethod = pay.payment_type_id === 'credit_card' ? 'Cartão de Crédito'
                      : pay.payment_type_id === 'debit_card'  ? 'Cartão de Débito'
                      : pay.payment_type_id === 'ticket'      ? 'Boleto'
                      : pay.payment_type_id === 'bank_transfer' ? 'Pix'
                      : pay.payment_type_id || 'Desconhecido';

      await atualizarStatus(pedidoId, status, payMethod, String(paymentId));
    }

    res.sendStatus(200);
  } catch (err) {
    console.error('Erro no webhook:', err);
    res.sendStatus(500);
  }
});

// ─────────────────────────────────────────────────────
//  GET /pedido/:id — consulta status de um pedido
// ─────────────────────────────────────────────────────
app.get('/pedido/:id', async (req, res) => {
  try {
    const sheets = getSheetsClient();
    const resp = await sheets.spreadsheets.values.get({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: 'Pedidos!A:J'
    });

    const rows = resp.data.values || [];
    const row  = rows.find(r => r[0] === req.params.id);

    if (!row) return res.status(404).json({ erro: 'Pedido não encontrado.' });

    res.json({
      pedido_id:  row[0],
      status:     row[1],
      produto:    row[2],
      tamanho:    row[3],
      preco:      row[4],
      cliente:    row[5],
      email:      row[6],
      telefone:   row[7],
      endereco:   row[8],
      data:       row[9]
    });
  } catch (err) {
    console.error('Erro ao buscar pedido:', err);
    res.status(500).json({ erro: 'Erro ao buscar pedido.' });
  }
});

// ── GOOGLE SHEETS HELPERS ────────────────────────────

async function salvarPedido({ pedidoId, status, produto, tamanho, preco, cliente }) {
  try {
    const sheets = getSheetsClient();

    // Garante que a aba "Pedidos" existe com cabeçalho
    await garantirAba(sheets);

    await sheets.spreadsheets.values.append({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range:         'Pedidos!A:K',
      valueInputOption: 'USER_ENTERED',
      requestBody: {
        values: [[
          pedidoId,
          status,
          produto,
          tamanho,
          `R$ ${Number(preco).toFixed(2).replace('.',',')}`,
          cliente.nome,
          cliente.email,
          cliente.telefone,
          `${cliente.endereco || ''} — CEP: ${cliente.cep || ''}`,
          formatDate(),
          ''   // método de pagamento (preenchido pelo webhook)
        ]]
      }
    });
  } catch (err) {
    console.error('Erro ao salvar pedido na planilha:', err);
  }
}

async function atualizarStatus(pedidoId, status, metodo, paymentId) {
  try {
    const sheets = getSheetsClient();
    const resp = await sheets.spreadsheets.values.get({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: 'Pedidos!A:A'
    });

    const rows = resp.data.values || [];
    const rowIdx = rows.findIndex(r => r[0] === pedidoId);
    if (rowIdx === -1) return;

    const sheetRow = rowIdx + 1; // planilha é 1-indexed
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      requestBody: {
        valueInputOption: 'USER_ENTERED',
        data: [
          { range: `Pedidos!B${sheetRow}`, values: [[status]]  },
          { range: `Pedidos!K${sheetRow}`, values: [[metodo]]  },
          { range: `Pedidos!L${sheetRow}`, values: [[paymentId]] }
        ]
      }
    });
  } catch (err) {
    console.error('Erro ao atualizar status:', err);
  }
}

async function garantirAba(sheets) {
  try {
    const info = await sheets.spreadsheets.get({
      spreadsheetId: process.env.GOOGLE_SHEET_ID
    });
    const abas = info.data.sheets.map(s => s.properties.title);

    if (!abas.includes('Pedidos')) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: process.env.GOOGLE_SHEET_ID,
        requestBody: { requests: [{ addSheet: { properties: { title: 'Pedidos' } } }] }
      });
    }

    // Verifica se já tem cabeçalho
    const head = await sheets.spreadsheets.values.get({
      spreadsheetId: process.env.GOOGLE_SHEET_ID,
      range: 'Pedidos!A1:L1'
    });

    if (!head.data.values || head.data.values[0]?.length === 0) {
      await sheets.spreadsheets.values.update({
        spreadsheetId: process.env.GOOGLE_SHEET_ID,
        range: 'Pedidos!A1:L1',
        valueInputOption: 'USER_ENTERED',
        requestBody: {
          values: [[
            '🆔 Pedido', '📦 Status', '👕 Produto', '📏 Tamanho',
            '💰 Valor', '👤 Cliente', '📧 Email', '📱 Telefone',
            '📍 Endereço', '🕐 Data', '💳 Pagamento', '🔑 ID MP'
          ]]
        }
      });
    }
  } catch (err) {
    console.error('Erro ao garantir aba:', err);
  }
}

// ── START ────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅ FRPJSTORE.BR Backend rodando na porta ${PORT}`);
});

module.exports = app; // necessário para o Vercel
