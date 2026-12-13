import React from "react";
import { cn } from "@/lib/utils";

interface Props {
  text: string;
  className?: string;
}

function renderInline(line: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      parts.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={match.index} className="font-semibold text-foreground">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code key={match.index} className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-brand">
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < line.length) {
    parts.push(line.slice(lastIndex));
  }

  return parts.length > 0 ? parts : [line];
}

export function MarkdownText({ text, className }: Props) {
  const lines = text.split("\n");
  const elements: React.ReactNode[] = [];
  let inCodeBlock = false;
  let codeBuffer: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";

    if (line.trim().startsWith("```")) {
      if (inCodeBlock) {
        elements.push(
          <pre key={`code-${i}`} className="my-2 overflow-x-auto rounded-lg border bg-muted/60 p-3 font-mono text-xs text-foreground">
            <code>{codeBuffer.join("\n")}</code>
          </pre>
        );
        codeBuffer = [];
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
      }
      continue;
    }

    if (inCodeBlock) {
      codeBuffer.push(line);
      continue;
    }

    const trimmed = line.trim();

    if (!trimmed) {
      elements.push(<div key={`spacer-${i}`} className="h-2" />);
      continue;
    }

    if (trimmed.startsWith("### ")) {
      elements.push(
        <h4 key={`h3-${i}`} className="mt-3 mb-1 font-heading text-sm font-bold text-foreground">
          {renderInline(trimmed.slice(4))}
        </h4>
      );
    } else if (trimmed.startsWith("## ")) {
      elements.push(
        <h3 key={`h2-${i}`} className="mt-4 mb-1 font-heading text-base font-bold text-foreground">
          {renderInline(trimmed.slice(3))}
        </h3>
      );
    } else if (trimmed.startsWith("# ")) {
      elements.push(
        <h2 key={`h1-${i}`} className="mt-4 mb-1.5 font-heading text-lg font-bold text-foreground">
          {renderInline(trimmed.slice(2))}
        </h2>
      );
    } else if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      elements.push(
        <li key={`li-${i}`} className="ml-4 list-disc text-sm leading-relaxed text-foreground/90">
          {renderInline(trimmed.slice(2))}
        </li>
      );
    } else if (/^\d+\.\s/.test(trimmed)) {
      const match = trimmed.match(/^(\d+)\.\s(.*)$/);
      elements.push(
        <li key={`oli-${i}`} className="ml-4 list-decimal text-sm leading-relaxed text-foreground/90">
          {renderInline(match ? match[2] ?? "" : trimmed)}
        </li>
      );
    } else {
      elements.push(
        <p key={`p-${i}`} className="text-sm leading-relaxed text-foreground/90">
          {renderInline(line)}
        </p>
      );
    }
  }

  if (inCodeBlock && codeBuffer.length > 0) {
    elements.push(
      <pre key="code-end" className="my-2 overflow-x-auto rounded-lg border bg-muted/60 p-3 font-mono text-xs text-foreground">
        <code>{codeBuffer.join("\n")}</code>
      </pre>
    );
  }

  return <div className={cn("space-y-1", className)}>{elements}</div>;
}
  
