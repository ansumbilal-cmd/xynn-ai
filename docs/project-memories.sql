-- Long-term project memory (Claude-Mem style). Apply through Lovable (ask it to run this migration);
-- per AGENTS.md, migrations are not added to the repo by hand.
create table public.project_memories (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  user_id uuid not null,
  kind text not null check (kind in ('preference', 'architecture', 'bugfix', 'decision')),
  summary text not null check (char_length(summary) between 1 and 500),
  created_at timestamptz not null default now()
);

create index project_memories_project_recent_idx
  on public.project_memories (project_id, created_at desc);

alter table public.project_memories enable row level security;

create policy "Users read own project memories" on public.project_memories
  for select to authenticated using (auth.uid() = user_id);

create policy "Users add own project memories" on public.project_memories
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and exists (select 1 from public.projects p where p.id = project_id and p.user_id = auth.uid())
  );

create policy "Users delete own project memories" on public.project_memories
  for delete to authenticated using (auth.uid() = user_id);

grant select, insert, delete on public.project_memories to authenticated;
grant all on public.project_memories to service_role;
