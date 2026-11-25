// Gera um código de recuperação de senha para o dono do site.
// Uso: node scripts/codigo-recuperacao.mjs [minutos de validade, padrão 60]
// Depois: envie as mudanças para o GitHub (a Vercel publica sozinha) e passe o
// código ao dono. Ele vale uma única vez, até a hora indicada.
import crypto from 'node:crypto';
import fs from 'node:fs';

const minutes = Math.max(parseInt(process.argv[2], 10) || 60, 5);
const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
let code = '';
for (let i = 0; i < 10; i++) code += chars[crypto.randomInt(0, chars.length)];
const hash = crypto.createHash('sha256').update('reset:' + code).digest('hex');
const expires = new Date(Date.now() + minutes * 60000).toISOString();

fs.writeFileSync(new URL('../lib/reset-code.js', import.meta.url), `// Código de recuperação de senha do painel (uso único, com validade).
// Gerado com: node scripts/codigo-recuperacao.mjs
// Fica só o "hash" do código aqui; o código em si é passado ao dono do site.
export default ${JSON.stringify({ hash, expires }, null, 2)};
`);

console.log(`\nCódigo de recuperação: ${code.slice(0, 5)}-${code.slice(5)}`);
console.log(`Válido até: ${new Date(expires).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}\n`);
