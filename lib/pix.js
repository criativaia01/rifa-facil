// Gera o "Pix Copia e Cola" (BR Code) direto para a chave Pix do dono,
// no padrão do Banco Central. Funciona com qualquer banco (Inter, Nubank, Caixa…).
import { fail } from './util.js';

const field = (id, value) => {
  const v = String(value);
  if (v.length > 99) fail(400, `Campo Pix ${id} muito longo.`);
  return id + String(v.length).padStart(2, '0') + v;
};

// Remove acentos e caracteres que o padrão não aceita.
const clean = (s, max) => String(s || '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^A-Za-z0-9 .\-]/g, '').trim().slice(0, max);

export function crc16(payload) {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

// Ajusta a chave conforme o tipo escolhido no painel.
export function normalizeKey(key, type) {
  const raw = String(key || '').trim();
  const digits = raw.replace(/\D/g, '');
  switch (type) {
    case 'cpf':
      if (digits.length !== 11) fail(400, 'CPF da chave Pix deve ter 11 números.');
      return digits;
    case 'cnpj':
      if (digits.length !== 14) fail(400, 'CNPJ da chave Pix deve ter 14 números.');
      return digits;
    case 'celular': {
      let d = digits;
      if (d.length === 13 && d.startsWith('55')) d = d.slice(2);
      if (d.length !== 11 && d.length !== 10) fail(400, 'Celular da chave Pix deve ter DDD + número.');
      return '+55' + d;
    }
    case 'email':
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) fail(400, 'E-mail da chave Pix inválido.');
      return raw.toLowerCase();
    case 'aleatoria':
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw)) fail(400, 'Chave aleatória inválida (formato 123e4567-e89b-...).');
      return raw.toLowerCase();
    default:
      fail(400, 'Escolha o tipo da chave Pix.');
  }
}

export function brCode({ key, name, city, amount, txid, description }) {
  const account = field('00', 'br.gov.bcb.pix') + field('01', key) +
    (description ? field('02', clean(description, 40)) : '');
  let payload =
    field('00', '01') +
    field('26', account) +
    field('52', '0000') +
    field('53', '986') +
    (amount ? field('54', Number(amount).toFixed(2)) : '') +
    field('58', 'BR') +
    field('59', clean(name, 25) || 'RECEBEDOR') +
    field('60', clean(city, 15) || 'BRASIL') +
    // "***" = sem identificador: o formato aceito por todos os bancos em Pix estático.
    // (Alguns bancos recusam identificadores que eles mesmos não criaram.)
    field('62', field('05', txid ? String(txid).replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***' : '***')) +
    '6304';
  return payload + crc16(payload);
}

// Código curto do pedido (aparece para o comprador e no painel).
export const orderCode = (id) => String(id).replace(/-/g, '').slice(0, 8).toUpperCase();
