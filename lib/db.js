// Escolhe o banco: Supabase em produção, arquivo local para testes.
import * as supabase from './db-supabase.js';
import * as memory from './db-memory.js';

export const isMemory =
  process.env.DB_DRIVER === 'memory' || (!process.env.SUPABASE_URL && !process.env.VERCEL);
const db = isMemory ? memory : supabase;

export default db;
