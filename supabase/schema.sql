-- =====================================================================
--  RIFA FÁCIL — estrutura do banco (Supabase / PostgreSQL)
--  Como usar: no Supabase, abra "SQL Editor" → "New query", cole TODO
--  este arquivo e clique em "Run". Pode rodar de novo sem problema.
-- =====================================================================

create extension if not exists pgcrypto;

-- Configurações do site (nome, cores, WhatsApp, token do Mercado Pago…)
create table if not exists settings (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  value jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Campanhas (rifas)
create table if not exists campaigns (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  title text not null,
  subtitle text,
  description text,
  images jsonb not null default '[]'::jsonb,
  price numeric(12,2) not null default 1,
  total_numbers integer not null default 10000 check (total_numbers > 0),
  min_qty integer not null default 1,
  max_qty integer not null default 10000,
  packages jsonb not null default '[]'::jsonb,
  status text not null default 'draft' check (status in ('draft','active','paused','finished')),
  show_progress boolean not null default true,
  featured boolean not null default false,
  sort integer not null default 0,
  draw_date timestamptz,
  draw_info text,
  roulette_every integer not null default 0,
  winner_number integer,
  winner_name text,
  winner_phone text,
  winner_order_id uuid,
  extras jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
-- Atualização: destaque/etiqueta da campanha (para bancos criados antes)
alter table campaigns add column if not exists extras jsonb not null default '{}'::jsonb;

-- Pedidos (compras e resgates grátis)
create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  name text not null,
  phone text not null,
  email text,
  quantity integer not null check (quantity > 0),
  amount numeric(12,2) not null default 0,
  status text not null default 'pending',
  is_free boolean not null default false,
  free_link_id uuid,
  payment_id text,
  pix_code text,
  pix_qr_base64 text,
  expires_at timestamptz,
  paid_at timestamptz,
  spins_total integer not null default 0,
  spins_used integer not null default 0,
  seq bigint generated always as identity,
  ip text,
  created_at timestamptz not null default now()
);
alter table orders add column if not exists ip text;
create index if not exists orders_campaign_idx on orders(campaign_id);
create index if not exists orders_ip_idx on orders(ip, status);
create index if not exists orders_phone_idx on orders(phone);
create index if not exists orders_status_idx on orders(status, expires_at);
create index if not exists orders_created_idx on orders(created_at desc);

-- Números (títulos). A regra UNIQUE impede número repetido.
create table if not exists tickets (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  order_id uuid not null references orders(id) on delete cascade,
  number integer not null,
  status text not null default 'reserved',
  created_at timestamptz not null default now(),
  unique (campaign_id, number)
);
create index if not exists tickets_order_idx on tickets(order_id);
create index if not exists tickets_campaign_status_idx on tickets(campaign_id, status, number);

-- Títulos premiados (prêmio na hora para quem comprar o número)
create table if not exists prize_numbers (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  number integer not null,
  prize text not null,
  created_at timestamptz not null default now()
);
create index if not exists prize_numbers_campaign_idx on prize_numbers(campaign_id);

-- Prêmios da roleta instantânea
create table if not exists roulette_prizes (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  label text not null,
  quantity integer not null default 1,
  remaining integer not null default 1,
  chance numeric(6,2) not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists roulette_prizes_campaign_idx on roulette_prizes(campaign_id);

-- Giros da roleta
create table if not exists spins (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  campaign_id uuid not null references campaigns(id) on delete cascade,
  prize_id uuid,
  prize_label text,
  won boolean not null default false,
  name text,
  phone text,
  created_at timestamptz not null default now()
);
create index if not exists spins_campaign_idx on spins(campaign_id, won, created_at desc);
create index if not exists spins_order_idx on spins(order_id);

-- Links de números grátis
create table if not exists free_links (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  campaign_id uuid not null references campaigns(id) on delete cascade,
  title text,
  quantity integer not null default 1,
  max_claims integer not null default 0,
  expires_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Quem já resgatou cada link (1 por telefone)
create table if not exists free_claims (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references free_links(id) on delete cascade,
  phone text not null,
  order_id uuid,
  created_at timestamptz not null default now(),
  unique (link_id, phone)
);

-- Registro de segurança: armadilhas, campo isca, senhas erradas e bloqueios por IP.
-- Guardado por até 6 meses (Marco Civil da Internet, art. 15) e apagado sozinho depois.
create table if not exists security_events (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  ip text not null,
  path text,
  detail text,
  user_agent text,
  blocked_until timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists security_events_ip_idx on security_events(ip, kind, created_at desc);
create index if not exists security_events_blocked_idx on security_events(blocked_until) where blocked_until is not null;
create index if not exists security_events_created_idx on security_events(created_at desc);

-- Segurança: bloqueia acesso direto pelo navegador. O site acessa o banco
-- só pelo servidor, com a chave "service_role", que ignora estas regras.
alter table settings        enable row level security;
alter table campaigns       enable row level security;
alter table orders          enable row level security;
alter table tickets         enable row level security;
alter table prize_numbers   enable row level security;
alter table roulette_prizes enable row level security;
alter table spins           enable row level security;
alter table free_links      enable row level security;
alter table free_claims     enable row level security;
alter table security_events enable row level security;

-- Pasta pública para as fotos das campanhas e logo
insert into storage.buckets (id, name, public)
values ('imagens', 'imagens', true)
on conflict (id) do update set public = true;

-- Permissões para o servidor do site (chave service_role) usar a API REST.
grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
-- Ninguém acessa as tabelas direto pelo navegador.
revoke all on all tables in schema public from anon, authenticated;
