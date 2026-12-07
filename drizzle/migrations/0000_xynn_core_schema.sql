CREATE TABLE public.credit_accounts (
  user_id uuid PRIMARY KEY,
  balance integer NOT NULL DEFAULT 0 CHECK (balance >= 0),
  last_daily_bonus date,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.credit_accounts TO authenticated;
GRANT ALL ON public.credit_accounts TO service_role;
ALTER TABLE public.credit_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own credit account" ON public.credit_accounts FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE TABLE public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL,
  tool_id text NOT NULL,
  category text NOT NULL,
  model text NOT NULL,
  build_mode text NOT NULL,
  prompt text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX projects_user_id_idx ON public.projects (user_id, updated_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.projects TO authenticated;
GRANT ALL ON public.projects TO service_role;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own projects" ON public.projects FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE TABLE public.project_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  path text NOT NULL,
  content text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, path)
);
CREATE INDEX project_files_user_id_idx ON public.project_files (user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_files TO authenticated;
GRANT ALL ON public.project_files TO service_role;
ALTER TABLE public.project_files ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own project files" ON public.project_files FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id AND EXISTS (SELECT 1 FROM public.projects p WHERE p.id = project_id AND p.user_id = auth.uid()));

CREATE TABLE public.credit_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  amount integer NOT NULL,
  kind text NOT NULL,
  description text NOT NULL DEFAULT '',
  project_id uuid REFERENCES public.projects(id) ON DELETE SET NULL,
  balance_after integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX credit_transactions_user_idx ON public.credit_transactions (user_id, created_at DESC);
CREATE INDEX credit_transactions_project_idx ON public.credit_transactions (project_id);
GRANT SELECT ON public.credit_transactions TO authenticated;
GRANT ALL ON public.credit_transactions TO service_role;
ALTER TABLE public.credit_transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own credit transactions" ON public.credit_transactions FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE TABLE public.builds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  model text NOT NULL,
  build_mode text NOT NULL,
  prompt text NOT NULL,
  status text NOT NULL DEFAULT 'running',
  credits_charged integer NOT NULL DEFAULT 0,
  events jsonb NOT NULL DEFAULT '[]'::jsonb,
  error text,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX builds_project_idx ON public.builds (project_id, started_at DESC);
CREATE INDEX builds_user_idx ON public.builds (user_id, started_at DESC);
GRANT SELECT ON public.builds TO authenticated;
GRANT ALL ON public.builds TO service_role;
ALTER TABLE public.builds ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users read own builds" ON public.builds FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.touch_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;
CREATE TRIGGER projects_touch BEFORE UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER project_files_touch BEFORE UPDATE ON public.project_files FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Signed credit change, server-only. Fails when the balance would go negative.
CREATE OR REPLACE FUNCTION public.apply_credit_delta(_user_id uuid, _amount integer, _kind text, _description text, _project_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE new_balance integer;
BEGIN
  INSERT INTO public.credit_accounts (user_id, balance) VALUES (_user_id, 0) ON CONFLICT (user_id) DO NOTHING;
  UPDATE public.credit_accounts SET balance = balance + _amount
    WHERE user_id = _user_id AND balance + _amount >= 0
    RETURNING balance INTO new_balance;
  IF new_balance IS NULL THEN RAISE EXCEPTION 'INSUFFICIENT_CREDITS'; END IF;
  INSERT INTO public.credit_transactions (user_id, amount, kind, description, project_id, balance_after)
    VALUES (_user_id, _amount, _kind, _description, _project_id, new_balance);
  RETURN new_balance;
END $$;
REVOKE EXECUTE ON FUNCTION public.apply_credit_delta(uuid, integer, text, text, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_credit_delta(uuid, integer, text, text, uuid) TO service_role;

-- Daily bonus, once per UTC day, for the signed-in caller only.
CREATE OR REPLACE FUNCTION public.claim_daily_bonus() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); new_balance integer; bonus constant integer := 10;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'NOT_AUTHENTICATED'; END IF;
  INSERT INTO public.credit_accounts (user_id, balance) VALUES (uid, 0) ON CONFLICT (user_id) DO NOTHING;
  UPDATE public.credit_accounts SET balance = balance + bonus, last_daily_bonus = (now() AT TIME ZONE 'utc')::date
    WHERE user_id = uid AND (last_daily_bonus IS NULL OR last_daily_bonus < (now() AT TIME ZONE 'utc')::date)
    RETURNING balance INTO new_balance;
  IF new_balance IS NULL THEN RAISE EXCEPTION 'ALREADY_CLAIMED'; END IF;
  INSERT INTO public.credit_transactions (user_id, amount, kind, description, balance_after)
    VALUES (uid, bonus, 'daily_bonus', 'Daily bonus', new_balance);
  RETURN new_balance;
END $$;
REVOKE EXECUTE ON FUNCTION public.claim_daily_bonus() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.claim_daily_bonus() TO authenticated, service_role;

-- New user bonus on signup.
CREATE OR REPLACE FUNCTION public.handle_new_user_credits() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.credit_accounts (user_id, balance) VALUES (NEW.id, 100) ON CONFLICT (user_id) DO NOTHING;
  IF FOUND THEN
    INSERT INTO public.credit_transactions (user_id, amount, kind, description, balance_after)
      VALUES (NEW.id, 100, 'new_user_bonus', 'New user bonus', 100);
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user_credits() FROM public, anon, authenticated;
CREATE TRIGGER on_auth_user_created_credits AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user_credits();