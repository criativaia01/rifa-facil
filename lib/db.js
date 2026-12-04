// SQLite é o banco local padrão; Supabase segue como banco de produção.
import * as supabase from './db-supabase.js';
import * as memory from './db-memory.js';
const driver = process.env.DB_DRIVER;

export const isMemory = driver === 'memory';
export const isSqlite = driver === 'sqlite' || (!driver && !process.env.SUPABASE_URL && !process.env.VERCEL);
export const isLocal = isMemory || isSqlite;
const sqlite = isSqlite ? await import('./db-sqlite.js').catch((error) => {
  if (error && error.code === 'ERR_MODULE_NOT_FOUND' && /better-sqlite3/.test(error.message)) {
    throw new Error('SQLite não instalado. Rode "npm install" ou use DB_DRIVER=memory para testar sem banco.');
  }
  throw error;
}) : null;
const db = isMemory ? memory : isSqlite ? sqlite : supabase;

export default db;
