import { Link } from "@tanstack/react-router";
import { motion } from "motion/react";
import type { Tables } from "@/integrations/supabase/types";
import { getModel, getTool } from "@/lib/catalog";
import { timeAgo } from "./data";

const STATUS: Record<string, string> = { draft: "Draf", building: "Sedang build", ready: "Siap", failed: "Gagal" };

export function ProjectCard({ project, actions }: { project: Tables<"projects">; actions?: React.ReactNode }) {
  const tool = getTool(project.tool_id);
  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      whileHover={{ y: -3 }}
      transition={{ type: "spring", stiffness: 300, damping: 26 }}
      className="group relative flex flex-col overflow-hidden rounded-2xl border bg-card shadow-float"
    >
      <Link to="/workspace/$projectId" params={{ projectId: project.id }} className="block">
        <div className="dot-grid relative h-24 border-b bg-secondary/50">
          <span className="label-mono absolute left-3 top-3 rounded-sm bg-navy px-1.5 py-0.5 text-navy-foreground">{tool?.name ?? project.tool_id}</span>
          <svg viewBox="0 0 200 60" className="absolute inset-x-0 bottom-0 h-12 w-full" aria-hidden="true">
            <path d="M0 50 C40 10 70 55 110 30 S170 5 200 28" fill="none" stroke="var(--primary)" strokeWidth="1.5" className="flow-line opacity-60" />
          </svg>
        </div>
        <div className="p-3">
          <h3 className="truncate font-display text-base font-bold group-hover:text-primary">{project.name}</h3>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {getModel(project.model)?.name} · {STATUS[project.status] ?? project.status} · {timeAgo(project.updated_at)}
          </p>
        </div>
      </Link>
      {actions ? <div className="mt-auto flex items-center gap-1 border-t px-2 py-1.5">{actions}</div> : null}
    </motion.article>
  );
}
