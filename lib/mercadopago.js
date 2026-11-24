// Integração Pix com Mercado Pago (API oficial /v1/payments).
// Sem token configurado, em ambiente de teste, usa um Pix simulado.
import { fail } from './util.js';

const API = 'https://api.mercadopago.com';

export function isMock(token) {
  return !token && !process.env.VERCEL;
}

export async function createPix({ token, mock, amount, description, orderId, payerEmail, payerName, notificationUrl, expiresAt }) {
  if (mock || isMock(token)) {
    return {
      id: `mock-${orderId}`,
      status: 'pending',
      qr_code: `00020126MOCKPIX-${orderId}-VALOR-${amount.toFixed(2)}`,
      qr_code_base64: null,
      mock: true,
    };
  }
  if (!token) fail(500, 'Pagamento indisponível: o dono do site ainda não configurou o Mercado Pago.');

  const [firstName, ...rest] = String(payerName || 'Cliente').trim().split(/\s+/);
  const body = {
    transaction_amount: amount,
    description: String(description || 'Participação').slice(0, 250),
    payment_method_id: 'pix',
    external_reference: orderId,
    date_of_expiration: expiresAt,
    payer: { email: payerEmail, first_name: firstName, last_name: rest.join(' ') || undefined },
  };
  if (notificationUrl && notificationUrl.startsWith('https://')) body.notification_url = notificationUrl;

  const resp = await fetch(`${API}/v1/payments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-Idempotency-Key': orderId,
    },
    body: JSON.stringify(body),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    console.error('Mercado Pago erro', resp.status, data);
    fail(502, `Não foi possível gerar o Pix (${data.message || resp.status}).`);
  }
  const tx = (data.point_of_interaction && data.point_of_interaction.transaction_data) || {};
  return {
    id: String(data.id),
    status: data.status,
    qr_code: tx.qr_code,
    qr_code_base64: tx.qr_code_base64,
  };
}

export async function getPayment(token, paymentId) {
  if (!token || String(paymentId).startsWith('mock-')) return null;
  const resp = await fetch(`${API}/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!resp.ok) return null;
  const data = await resp.json();
  return {
    id: String(data.id),
    status: data.status, // approved, pending, rejected, cancelled, refunded...
    external_reference: data.external_reference,
    amount: data.transaction_amount,
  };
}
