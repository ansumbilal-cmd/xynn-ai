alter table public.plans add column if not exists models text[] not null default '{gemini}';
update public.plans set gemini_slug = 'google/gemini-3.8-flash', model_label = 'Gemini Flash', daily_credits = 5, models = '{gemini}' where id = 'free';
update public.plans set gemini_slug = 'google/gemini-4-argon', model_label = 'Gemini Argon', models = '{gemini}' where id = 'starter';
update public.plans set gemini_slug = 'google/gemini-4-carbon', model_label = 'Gemini Carbon', models = '{gemini}' where id = 'standard';
update public.plans set gemini_slug = 'google/gemini-4-carbon', model_label = 'Claude Sonnet 5.5 + Gemini Carbon', models = '{gemini,sonnet}' where id = 'pro';
update public.plans set gemini_slug = 'google/gemini-4-carbon', model_label = 'Astra 6 GPT + Claude Sonnet + Gemini', models = '{gemini,sonnet,astra}' where id = 'astra';
insert into public.plans (id, name, tagline, sort, price_monthly, daily_credits, monthly_credits, monthly_token_limit, max_project_kb, astra_enabled, gemini_slug, model_label, watermark, priority, connectors, features)
values ('ultra', 'Ultra', 'Claude Opus 5.5 dan semua model untuk pekerjaan terberat.', 5, 499000, 100, 4000, 30000000, 8000, true, 'google/gemini-4-carbon', 'Claude Opus 5.5 + semua model', false, 5, true,
  '["Claude Opus 5.5", "Astra 6 GPT, Claude Sonnet, dan Gemini", "Prioritas build tertinggi", "Dukungan Unreal Engine dan Blender lewat connector", "Tanpa watermark", "Subdomain gratis XYNN AI"]'::jsonb)
on conflict (id) do nothing;
update public.plans set models = '{gemini,sonnet,astra,opus}' where id = 'ultra';

create or replace function public.effective_plan(_user_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when public.has_role(_user_id, 'owner') then 'ultra'
    else coalesce((select s.plan_id from public.subscriptions s join public.plans p on p.id = s.plan_id
                   where s.user_id = _user_id and s.status = 'active' and s.current_period_end > now()), 'free')
  end
$$;
revoke execute on function public.effective_plan(uuid) from public, anon, authenticated;
grant execute on function public.effective_plan(uuid) to service_role;

alter table public.builds add column if not exists changes jsonb not null default '[]'::jsonb;
alter table public.builds add column if not exists heartbeat_at timestamptz not null default now();
alter table public.publications add column if not exists kind text not null default 'web';
create index if not exists builds_project_started_idx on public.builds (project_id, started_at desc);
create index if not exists project_messages_project_idx on public.project_messages (project_id, created_at);