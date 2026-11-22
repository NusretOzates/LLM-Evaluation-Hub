import { Bot, ChevronDown, Settings2, Terminal, User, Wrench } from "lucide-react";
import { useState } from "react";
import type { JsonValue } from "~/catalog-types";
import { Badge } from "~/components/ui/badge";
import { cn } from "~/lib/utils";

type GenericMessage = {
  role?: string;
  content?: unknown;
  tool_calls?: unknown;
  thinking?: unknown;
  name?: unknown;
};

function extractText(content: unknown): string | null {
  if (typeof content === "string") return content === "" ? null : content;
  if (!Array.isArray(content)) return null;
  const parts = content
    .map((part) => {
      if (typeof part === "object" && part !== null && "text" in part && typeof part.text === "string") {
        return part.text;
      }
      if (typeof part === "object" && part !== null && "type" in part && typeof part.type === "string") {
        return `[${part.type}]`;
      }
      return "";
    })
    .filter((s) => s !== "");
  return parts.length === 0 ? null : parts.join("\n");
}

function isJsonLike(text: string): boolean {
  const t = text.trim();
  if (!t.startsWith("{") && !t.startsWith("[")) return false;
  try {
    JSON.parse(t);
    return true;
  } catch {
    return false;
  }
}

function formatCall(call: unknown): string {
  if (typeof call === "object" && call !== null && "function" in call) {
    const fn = (call as { function?: { name?: unknown; arguments?: unknown } }).function;
    if (fn && typeof fn.name === "string") {
      return `${fn.name}(${JSON.stringify(fn.arguments ?? {})})`;
    }
  }
  return JSON.stringify(call);
}

export function ConversationView({
  conversation,
  expectedOutput,
  extras,
  segments,
  tools,
  compact = false,
  className,
}: {
  conversation: Array<GenericMessage | Record<string, unknown>>;
  expectedOutput?: JsonValue | undefined;
  extras?: Record<string, JsonValue> | undefined;
  segments?: Record<string, string> | undefined;
  tools?: Array<Record<string, unknown>> | undefined;
  compact?: boolean;
  className?: string;
}) {
  const segmentEntries = Object.entries(segments ?? {});
  const extraEntries = Object.entries(extras ?? {});
  const toolList = tools ?? [];

  return (
    <div className={cn("space-y-4", className)}>
      {segmentEntries.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {segmentEntries.map(([key, value]) => (
            <Badge key={key} variant="outline" className="gap-1.5 font-normal py-0.5 px-2">
              <span className="text-muted-foreground">{key}</span>
              <span className="font-mono font-medium text-foreground">{value === "" ? "(empty)" : value}</span>
            </Badge>
          ))}
        </div>
      )}

      <div className="space-y-2.5">
        {conversation.map((raw, index) => (
          <MessageBubble
            key={`${String(raw.role ?? "msg")}-${index}`}
            message={raw as GenericMessage}
            compact={compact}
          />
        ))}
      </div>

      {expectedOutput !== null && expectedOutput !== undefined && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/6 p-3.5 space-y-1.5">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
            <span>Expected output</span>
          </div>
          {typeof expectedOutput === "string" ? (
            <p className="text-sm leading-relaxed whitespace-pre-wrap break-words text-foreground">{expectedOutput}</p>
          ) : (
            <pre className="text-xs font-mono leading-relaxed whitespace-pre-wrap break-words text-foreground">
              {JSON.stringify(expectedOutput, null, 2)}
            </pre>
          )}
        </div>
      )}

      {extraEntries.length > 0 && (
        <div className="rounded-lg border border-border bg-muted/25 p-3.5 space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Extras</div>
          <dl className="grid grid-cols-1 gap-2">
            {extraEntries.map(([key, value]) => (
              <div key={key} className="space-y-0.5">
                <dt className="text-xs font-mono font-medium text-muted-foreground">{key}</dt>
                <dd className="text-xs text-foreground">
                  {typeof value === "string" ? (
                    <p className="whitespace-pre-wrap break-words leading-relaxed">{value}</p>
                  ) : (
                    <pre className="font-mono whitespace-pre-wrap break-words bg-background/60 rounded p-2 border border-border/60">
                      {JSON.stringify(value, null, 2)}
                    </pre>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {toolList.length > 0 && <ToolsAccordion tools={toolList} />}
    </div>
  );
}

function MessageBubble({ message, compact }: { message: GenericMessage; compact: boolean }) {
  const role = String(message.role ?? "user");
  const text = extractText(message.content);
  const toolCalls = Array.isArray(message.tool_calls) && message.tool_calls.length > 0 ? message.tool_calls : null;
  const thinking = typeof message.thinking === "string" && message.thinking.trim() !== "" ? message.thinking : null;
  const [systemOpen, setSystemOpen] = useState(false);

  if (role === "system") {
    return (
      <div className="rounded-lg border border-border/80 bg-muted/35 overflow-hidden">
        <button
          type="button"
          onClick={() => setSystemOpen((v) => !v)}
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-muted/60 transition-colors cursor-pointer"
        >
          <Settings2 className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="font-mono uppercase text-[11px] font-medium text-muted-foreground">system</span>
          <span className="truncate text-muted-foreground flex-1">
            {text ? text.replace(/\s+/g, " ") : "Empty system message"}
          </span>
          <ChevronDown
            className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", systemOpen && "rotate-180")}
          />
        </button>
        {systemOpen && (
          <div className="border-t border-border/70 px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words text-foreground/90">
            {text ?? "No content"}
          </div>
        )}
      </div>
    );
  }

  const isUser = role === "user";
  const isTool = role === "tool";
  const Icon = isUser ? User : isTool ? Terminal : Bot;

  return (
    <div
      className={cn(
        "rounded-lg border p-3.5 space-y-2",
        isUser && "border-border bg-card",
        !isUser && !isTool && "border-primary/20 bg-primary/[0.035]",
        isTool && "border-border/80 bg-muted/30",
      )}
    >
      <div className="flex items-center gap-2 text-xs">
        <span
          className={cn(
            "inline-flex items-center gap-1.5 font-mono text-[11px] font-medium uppercase tracking-wide",
            isUser && "text-foreground/80",
            !isUser && !isTool && "text-primary",
            isTool && "text-muted-foreground",
          )}
        >
          <Icon className="size-3.5" aria-hidden="true" />
          {role}
        </span>
        {isTool && typeof message.name === "string" && (
          <Badge variant="outline" className="font-mono text-[11px] py-0">
            {message.name}
          </Badge>
        )}
      </div>

      {thinking && (
        <details className="rounded-md border border-border/70 bg-muted/40 px-3 py-2 text-xs">
          <summary className="cursor-pointer font-medium text-muted-foreground select-none">Thinking trace</summary>
          <p className="mt-2 whitespace-pre-wrap break-words text-muted-foreground leading-relaxed">{thinking}</p>
        </details>
      )}

      {text === null && toolCalls === null ? <p className="text-xs italic text-muted-foreground">No content</p> : null}

      {text !== null &&
        (isTool && isJsonLike(text) ? (
          <pre className="text-xs font-mono leading-relaxed whitespace-pre-wrap break-words bg-background/70 rounded-md border border-border/70 p-2.5">
            {JSON.stringify(JSON.parse(text), null, 2)}
          </pre>
        ) : (
          <p
            className={cn(
              "whitespace-pre-wrap break-words text-foreground",
              compact ? "text-[13px] leading-relaxed" : "text-[15px] leading-[1.65]",
            )}
          >
            {text}
          </p>
        ))}

      {toolCalls && (
        <div className="space-y-1.5 pt-1">
          {toolCalls.map((call, idx) => (
            <code
              key={idx}
              className="block rounded-md border border-border bg-muted/50 px-2.5 py-1.5 text-xs font-mono text-foreground break-all"
            >
              {formatCall(call)}
            </code>
          ))}
        </div>
      )}
    </div>
  );
}

function ToolsAccordion({ tools }: { tools: Array<Record<string, unknown>> }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-lg border border-border bg-card overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-medium hover:bg-muted/40 transition-colors cursor-pointer"
      >
        <span className="inline-flex items-center gap-2">
          <Wrench className="size-3.5 text-muted-foreground" />
          Available tools
          <Badge variant="secondary" className="font-mono text-[11px]">
            {tools.length}
          </Badge>
        </span>
        <ChevronDown className={cn("size-3.5 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="border-t border-border p-3 space-y-2 bg-muted/20">
          {tools.map((tool, index) => {
            const fn =
              typeof tool.function === "object" && tool.function !== null
                ? (tool.function as Record<string, unknown>)
                : tool;
            const name = typeof fn.name === "string" ? fn.name : `tool_${index + 1}`;
            const desc = typeof fn.description === "string" ? fn.description : null;
            return (
              <details key={`${name}-${index}`} className="rounded-md border border-border bg-card px-3 py-2">
                <summary className="cursor-pointer text-xs font-mono font-medium flex items-center gap-2">
                  <span>{name}</span>
                  {desc && <span className="font-sans font-normal text-muted-foreground truncate">{desc}</span>}
                </summary>
                <pre className="mt-2 text-[11px] font-mono whitespace-pre-wrap break-words bg-muted/40 p-2 rounded">
                  {JSON.stringify(tool, null, 2)}
                </pre>
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
}
