// Integração Pix com Mercado Pago (API oficial /v1/payments).
// Sem token configurado, em ambiente de teste, usa um Pix simulado.
import crypto from 'node:crypto';
import { fail } from './util.js';

const API = 'https://api.mercadopago.com';

export function isMock(token) {
  return !token && !process.env.VERCEL;
}

// Aceita avisos com até 10 minutos de diferença do relógio (o Mercado Pago manda ts em ms).
export const WEBHOOK_MAX_AGE_MS = 10 * 60 * 1000;

export function verifyWebhookSignature(dataId, requestId, signature, secret, now = Date.now()) {
  if (!dataId || !requestId || !signature || !secret) return false;
  const fields = Object.fromEntries(String(signature).split(',').map((part) => {
    const index = part.indexOf('=');
    return index < 0 ? ['', ''] : [part.slice(0, index).trim(), part.slice(index + 1).trim()];
  }));
  if (!/^\d+$/.test(fields.ts || '') || !/^[a-f\d]{64}$/i.test(fields.v1 || '')) return false;
  const tsMs = fields.ts.length <= 11 ? Number(fields.ts) * 1000 : Number(fields.ts);
  if (Math.abs(now - tsMs) > WEBHOOK_MAX_AGE_MS) return false;
  const manifest = `id:${String(dataId).toLowerCase()};request-id:${requestId};ts:${fields.ts};`;
  const expected = crypto.createHmac('sha256', secret).update(manifest).digest();
  const received = Buffer.from(fields.v1, 'hex');
  return received.length === expected.length && crypto.timingSafeEqual(received, expected);
}

export function paymentMatchesOrder(payment, order) {
  return !!payment && !!order
    && payment.status === 'approved'
    && String(payment.id) === String(order.payment_id)
    && String(payment.external_reference) === String(order.id)
    && payment.currency_id === 'BRL'
    && Number.isFinite(Number(payment.amount))
    && Math.round(Number(payment.amount) * 100) === Math.round(Number(order.amount) * 100);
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
    currency_id: data.currency_id,
  };
}
