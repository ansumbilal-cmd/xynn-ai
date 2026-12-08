
-- ROLES
create type public.app_role as enum ('owner','admin','user');
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "Users read own roles" on public.user_roles for select to authenticated using (auth.uid() = user_id);

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

create or replace function public.grant_owner_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if lower(NEW.email) = 'ansumbilal@gmail.com' and NEW.email_confirmed_at is not null then
    insert into public.user_roles (user_id, role) values (NEW.id, 'owner') on conflict do nothing;
  end if;
  return NEW;
end $$;
revoke execute on function public.grant_owner_role() from public, anon, authenticated;
create trigger on_auth_user_owner_role after insert or update of email, email_confirmed_at on auth.users
  for each row execute function public.grant_owner_role();
insert into public.user_roles (user_id, role)
  select id, 'owner' from auth.users where lower(email) = 'ansumbilal@gmail.com' and email_confirmed_at is not null
  on conflict do nothing;

-- PLANS
create table public.plans (
  id text primary key,
  name text not null,
  tagline text not null default '',
  sort integer not null default 0,
  price_monthly integer not null default 0,
  price_yearly integer,
  normal_price_monthly integer,
  promo_label text,
  daily_credits integer not null default 0,
  monthly_credits integer not null default 0,
  monthly_token_limit bigint not null default 0,
  max_project_kb integer not null default 300,
  astra_enabled boolean not null default false,
  gemini_slug text not null default 'google/gemini-3.1-flash-lite',
  model_label text not null default '',
  watermark boolean not null default false,
  priority integer not null default 0,
  connectors boolean not null default false,
  features jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);
grant select on public.plans to anon, authenticated;
grant all on public.plans to service_role;
alter table public.plans enable row level security;
create policy "Anyone reads plans" on public.plans for select to anon, authenticated using (true);

insert into public.plans (id, name, tagline, sort, price_monthly, price_yearly, normal_price_monthly, promo_label, daily_credits, monthly_credits, monthly_token_limit, max_project_kb, astra_enabled, gemini_slug, model_label, watermark, priority, connectors, features) values
('free','Free','Mulai membuat game dan website tanpa biaya.',0,0,null,null,null,10,0,300000,200,false,'google/gemini-3.1-flash-lite','Model AI dasar',true,0,false,
 '["Game 2D, game 3D, dan Web Game","Website dan aplikasi sederhana","Kualitas 3D standar, detail lebih sederhana","Kredit harian terbatas","Batas ukuran proyek","Antrean build standar","Watermark XYNN AI pada hasil publikasi","Subdomain gratis"]'),
('starter','Starter','Model ekonomis dengan kredit lebih banyak.',1,50000,null,null,null,20,300,2000000,500,false,'google/gemini-3.8-flash','Model AI ekonomis',false,1,false,
 '["Game 2D dan 3D","Kualitas visual lebih baik dari Free","Website dan Web Game","Kredit harian lebih banyak","Revisi proyek","Tanpa watermark","Subdomain gratis XYNN AI"]'),
('standard','Standard','Model menengah untuk gameplay lebih kompleks.',2,75000,null,null,null,30,600,5000000,1000,false,'google/gemini-4-hydrogen','Model AI menengah',false,2,false,
 '["Game 2D dan 3D","Environment lebih detail","Gameplay lebih kompleks","Website dan aplikasi","Kredit lebih besar","Tanpa watermark","Subdomain gratis XYNN AI"]'),
('pro','Pro','Model premium alternatif dengan prioritas build.',3,175000,null,null,null,50,1500,12000000,2000,false,'google/gemini-4-carbon','Model AI premium alternatif',false,3,true,
 '["Game 2D dan 3D kompleks","Animasi dan gameplay lebih lengkap","Website dan aplikasi kompleks","Dukungan Blender dan Unreal Engine lewat connector","Prioritas build","Tanpa watermark","Subdomain gratis XYNN AI"]'),
('astra','Astra Premium','Astra 6 GPT dengan kemampuan paling lengkap.',4,275000,2500000,350000,'Harga khusus pengguna pertama',80,3000,25000000,4000,true,'google/gemini-4-carbon','Astra 6 GPT + Gemini',false,4,true,
 '["Menggunakan Astra 6 GPT","Kredit dan token premium","Game 2D dan 3D, website, dan aplikasi","Dukungan Unreal Engine dan Blender","Background Build dan Live Build Chat","Prioritas pengerjaan","Tanpa watermark","Subdomain gratis XYNN AI"]');

create table public.subscriptions (
  user_id uuid primary key,
  plan_id text not null references public.plans(id),
  billing_interval text not null default 'month',
  status text not null default 'active',
  current_period_end timestamptz not null,
  source text not null default 'owner_grant',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.subscriptions to authenticated;
grant all on public.subscriptions to service_role;
alter table public.subscriptions enable row level security;
create policy "Users read own subscription" on public.subscriptions for select to authenticated using (auth.uid() = user_id);

create table public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
grant all on public.app_settings to service_role;
alter table public.app_settings enable row level security;
insert into public.app_settings (key, value) values
 ('custom_domain_fee', '50000'), ('new_user_bonus', '100'), ('chat_cost', '1'),
 ('publish_base_domain', '"xynnai.com"'), ('watermark_text', '"Dibuat dengan XYNN AI"'),
 ('astra_enabled', 'true'), ('gemini_enabled', 'true');

create or replace function public.effective_plan(_user_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when public.has_role(_user_id, 'owner') then 'astra'
    else coalesce((select s.plan_id from public.subscriptions s join public.plans p on p.id = s.plan_id
                   where s.user_id = _user_id and s.status = 'active' and s.current_period_end > now()), 'free')
  end
$$;
revoke execute on function public.effective_plan(uuid) from public, anon, authenticated;
grant execute on function public.effective_plan(uuid) to service_role;

-- CREDITS
alter table public.credit_accounts add column last_monthly_grant timestamptz;
revoke execute on function public.apply_credit_delta(uuid, integer, text, text, uuid) from public, anon, authenticated;
grant execute on function public.apply_credit_delta(uuid, integer, text, text, uuid) to service_role;
revoke execute on function public.handle_new_user_credits() from public, anon, authenticated;

create or replace function public.handle_new_user_credits()
returns trigger language plpgsql security definer set search_path = public as $$
declare bonus integer := coalesce((select (value #>> '{}')::integer from public.app_settings where key = 'new_user_bonus'), 100);
begin
  insert into public.credit_accounts (user_id, balance) values (NEW.id, bonus) on conflict (user_id) do nothing;
  if found then
    insert into public.credit_transactions (user_id, amount, kind, description, balance_after)
      values (NEW.id, bonus, 'new_user_bonus', 'New user bonus', bonus);
  end if;
  return NEW;
end $$;

create or replace function public.claim_daily_bonus()
returns integer language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); new_balance integer; bonus integer;
begin
  if uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select daily_credits into bonus from public.plans where id = public.effective_plan(uid);
  bonus := coalesce(bonus, 0);
  if bonus <= 0 then raise exception 'NO_DAILY_CREDITS'; end if;
  insert into public.credit_accounts (user_id, balance) values (uid, 0) on conflict (user_id) do nothing;
  update public.credit_accounts set balance = balance + bonus, last_daily_bonus = (now() at time zone 'utc')::date
    where user_id = uid and (last_daily_bonus is null or last_daily_bonus < (now() at time zone 'utc')::date)
    returning balance into new_balance;
  if new_balance is null then raise exception 'ALREADY_CLAIMED'; end if;
  insert into public.credit_transactions (user_id, amount, kind, description, balance_after)
    values (uid, bonus, 'daily_bonus', 'Kredit harian paket', new_balance);
  return new_balance;
end $$;

create or replace function public.claim_plan_credits()
returns integer language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); new_balance integer; amount integer; plan text;
begin
  if uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  plan := public.effective_plan(uid);
  select monthly_credits into amount from public.plans where id = plan;
  amount := coalesce(amount, 0);
  if amount <= 0 then raise exception 'NO_MONTHLY_CREDITS'; end if;
  insert into public.credit_accounts (user_id, balance) values (uid, 0) on conflict (user_id) do nothing;
  update public.credit_accounts set balance = balance + amount, last_monthly_grant = now()
    where user_id = uid and (last_monthly_grant is null or last_monthly_grant <= now() - interval '30 days')
    returning balance into new_balance;
  if new_balance is null then raise exception 'ALREADY_CLAIMED'; end if;
  insert into public.credit_transactions (user_id, amount, kind, description, balance_after)
    values (uid, amount, 'plan_credits', 'Kredit bulanan paket ' || plan, new_balance);
  return new_balance;
end $$;
revoke execute on function public.claim_plan_credits() from public, anon;
grant execute on function public.claim_plan_credits() to authenticated;

-- PROJECTS / BUILDS
alter table public.projects
  add column description text not null default '',
  add column worker_id uuid,
  add column worker_heartbeat timestamptz;
alter table public.builds
  add column message_id uuid,
  add column model_slug text,
  add column kind text not null default 'build',
  add column input_tokens integer not null default 0,
  add column output_tokens integer not null default 0,
  add column progress jsonb not null default '{}'::jsonb,
  add column summary text;
create index builds_user_started_idx on public.builds (user_id, started_at desc);
create index builds_project_started_idx on public.builds (project_id, started_at desc);

create table public.project_messages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null,
  role text not null check (role in ('user','assistant')),
  content text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  status text not null default 'done',
  build_id uuid,
  created_at timestamptz not null default now()
);
create index project_messages_project_idx on public.project_messages (project_id, created_at);
create index project_messages_queue_idx on public.project_messages (status) where status in ('queued','processing');
grant select on public.project_messages to authenticated;
grant all on public.project_messages to service_role;
alter table public.project_messages enable row level security;
create policy "Users read own project messages" on public.project_messages for select to authenticated using (auth.uid() = user_id);

create table public.project_assets (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  name text not null,
  storage_path text not null,
  mime text not null default 'application/octet-stream',
  size integer not null default 0,
  created_at timestamptz not null default now()
);
grant select, insert, delete on public.project_assets to authenticated;
grant all on public.project_assets to service_role;
alter table public.project_assets enable row level security;
create policy "Users read own assets" on public.project_assets for select to authenticated using (auth.uid() = user_id);
create policy "Users add own assets" on public.project_assets for insert to authenticated
  with check (auth.uid() = user_id and storage_path like auth.uid()::text || '/%'
    and exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()));
create policy "Users delete own assets" on public.project_assets for delete to authenticated using (auth.uid() = user_id);

create table public.publications (
  project_id uuid primary key references public.projects(id) on delete cascade,
  user_id uuid not null,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  title text not null default '',
  doc text not null,
  published_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.publications to authenticated;
grant all on public.publications to service_role;
alter table public.publications enable row level security;
create policy "Users read own publications" on public.publications for select to authenticated using (auth.uid() = user_id);

create table public.domains (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  project_id uuid not null references public.projects(id) on delete cascade,
  hostname text not null unique,
  verify_token text not null,
  status text not null default 'pending',
  fee integer not null default 0,
  fee_status text not null default 'unpaid',
  created_at timestamptz not null default now(),
  verified_at timestamptz
);
grant select, delete on public.domains to authenticated;
grant all on public.domains to service_role;
alter table public.domains enable row level security;
create policy "Users read own domains" on public.domains for select to authenticated using (auth.uid() = user_id);
create policy "Users delete own domains" on public.domains for delete to authenticated using (auth.uid() = user_id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  project_id uuid references public.projects(id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null default '',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
grant select, update on public.notifications to authenticated;
grant all on public.notifications to service_role;
alter table public.notifications enable row level security;
create policy "Users read own notifications" on public.notifications for select to authenticated using (auth.uid() = user_id);
create policy "Users mark own notifications" on public.notifications for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table public.connector_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  kind text not null check (kind in ('blender','unreal')),
  token_hash text not null unique,
  last_seen_at timestamptz,
  created_at timestamptz not null default now()
);
grant select (id, user_id, kind, last_seen_at, created_at), delete on public.connector_tokens to authenticated;
grant all on public.connector_tokens to service_role;
alter table public.connector_tokens enable row level security;
create policy "Users read own connector tokens" on public.connector_tokens for select to authenticated using (auth.uid() = user_id);
create policy "Users delete own connector tokens" on public.connector_tokens for delete to authenticated using (auth.uid() = user_id);

create table public.connector_commands (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  kind text not null check (kind in ('blender','unreal')),
  title text not null,
  script text not null,
  status text not null default 'pending',
  result text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index connector_commands_queue_idx on public.connector_commands (user_id, kind, status, created_at);
grant select, insert on public.connector_commands to authenticated;
grant all on public.connector_commands to service_role;
alter table public.connector_commands enable row level security;
create policy "Users read own connector commands" on public.connector_commands for select to authenticated using (auth.uid() = user_id);
create policy "Users queue own connector commands" on public.connector_commands for insert to authenticated
  with check (auth.uid() = user_id and status = 'pending' and result is null
    and exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid()));

-- STORAGE policies for the private project-assets bucket (files live under <user id>/...)
create policy "Users read own project assets" on storage.objects for select to authenticated
  using (bucket_id = 'project-assets' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users upload own project assets" on storage.objects for insert to authenticated
  with check (bucket_id = 'project-assets' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users delete own project assets" on storage.objects for delete to authenticated
  using (bucket_id = 'project-assets' and (storage.foldername(name))[1] = auth.uid()::text);
