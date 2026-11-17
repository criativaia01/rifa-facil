// Envio de imagens: Supabase Storage em produção, pasta local nos testes.
import fs from 'node:fs';
import path from 'node:path';
import { isMemory } from './db.js';
import { fail, uid } from './util.js';

const BUCKET = process.env.SUPABASE_BUCKET || 'imagens';
const MAX_BYTES = 4 * 1024 * 1024;
const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

// dataUrl = "data:image/jpeg;base64,...."
export async function uploadImage(dataUrl) {
  const m = /^data:(image\/[a-z]+);base64,(.+)$/i.exec(String(dataUrl || ''));
  if (!m) fail(400, 'Imagem inválida.');
  const type = m[1].toLowerCase();
  const ext = TYPES[type];
  if (!ext) fail(400, 'Formato não suportado. Use JPG, PNG, WEBP ou GIF.');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > MAX_BYTES) fail(400, 'Imagem muito grande (máx. 4 MB).');
  const name = `${new Date().toISOString().slice(0, 10)}/${uid()}.${ext}`;

  if (isMemory) {
    const dir = path.join(process.cwd(), 'public', 'uploads', path.dirname(name));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(process.cwd(), 'public', 'uploads', name), buf);
    return `/uploads/${name}`;
  }

  const base = process.env.SUPABASE_URL.replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const resp = await fetch(`${base}/storage/v1/object/${BUCKET}/${name}`, {
    method: 'POST',
    headers: { ...(key.startsWith('sb_') ? {} : { Authorization: `Bearer ${key}` }), apikey: key, 'Content-Type': type, 'x-upsert': 'true' },
    body: buf,
  });
  if (!resp.ok) {
    const t = await resp.text();
    fail(500, `Falha ao enviar imagem: ${t.slice(0, 200)}`);
  }
  return `${base}/storage/v1/object/public/${BUCKET}/${name}`;
}
