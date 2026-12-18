import { queryOptions, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { getAccess, getModelState } from "@/lib/workspace.functions";

export const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: async () => (await supabase.auth.getUser()).data.user ?? null,
  staleTime: 60_000,
});

export const creditsQuery = queryOptions({
  queryKey: ["credits"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("credit_accounts")
      .select("balance, last_daily_bonus")
      .maybeSingle();
    if (error) throw error;
    return data ?? { balance: 0, last_daily_bonus: null };
  },
});

export const projectsQuery = queryOptions({
  queryKey: ["projects"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("projects")
      .select("*")
      .order("updated_at", { ascending: false });
    if (error) throw error;
    return data;
  },
});

export const transactionsQuery = queryOptions({
  queryKey: ["transactions"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("credit_transactions")
      .select("id, amount, kind, description, balance_after, created_at")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw error;
    return data;
  },
});

export const buildsQuery = queryOptions({
  queryKey: ["builds"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("builds")
      .select(
        "id, project_id, model, build_mode, prompt, status, credits_charged, started_at, finished_at",
      )
      .order("started_at", { ascending: false })
      .limit(200);
    if (error) throw error;
    return data;
  },
});

export const useMe = () => useQuery(meQuery);
export const useCredits = () => useQuery(creditsQuery);

export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

export function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "baru saja";
  if (s < 3600) return `${Math.floor(s / 60)} mnt lalu`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`;
  return `${Math.floor(s / 86400)} hari lalu`;
}

/** The signed-in user's plan: which models it unlocks and what a chat turn costs. Resolved on the server. */
export function useAccess() {
  const load = useServerFn(getAccess);
  return useQuery({ queryKey: ["access"], queryFn: () => load(), staleTime: 60_000 });
}

/** The saved Gemini choice and live availability. Shared by the AI Model page, the chat box and the header. */
export const MODEL_STATE_KEY = ["model-state"] as const;
export function useModelState() {
  const load = useServerFn(getModelState);
  return useQuery({ queryKey: MODEL_STATE_KEY, queryFn: () => load(), staleTime: 30_000 });
}
