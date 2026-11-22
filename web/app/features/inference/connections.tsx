import { Cable, KeyRound, Pencil, Plus, Server, SlidersHorizontal, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "~/components/ui/sheet";
import { EmptyStateCard } from "~/components/workbench/empty-state";
import { PageHeader } from "~/components/workbench/page-header";
import { api, newProfile, type Profile } from "./api";

export function meta() {
  return [{ title: "Connections · Eval Hub" }];
}

export function message(e: unknown) {
  return e instanceof Error ? e.message : "Something went wrong.";
}

export default function Connections() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [editing, setEditing] = useState<Profile | null>(null);
  const [toDelete, setToDelete] = useState<Profile | null>(null);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setProfiles(await api.profiles());
      setError("");
    } catch (e) {
      setError(message(e));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setFormError("");
    try {
      await api.saveProfile(editing);
      toast.success(editing.id ? `Updated "${editing.name}"` : `Added "${editing.name}"`);
      setEditing(null);
      await refresh();
    } catch (cause) {
      setFormError(message(cause));
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!toDelete) return;
    setBusy(true);
    try {
      await api.deleteProfile(toDelete.id);
      toast.success(`Deleted "${toDelete.name}"`);
      setToDelete(null);
      await refresh();
    } catch (cause) {
      toast.error(message(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <PageHeader
        title="Connections"
        badge={
          <Badge variant="secondary" className="font-mono">
            {profiles.length}
          </Badge>
        }
        description="OpenAI-compatible Chat Completions endpoints. API keys remain on the server and are referenced only by environment variable name."
        actions={
          <Button
            size="sm"
            onClick={() => {
              setFormError("");
              setEditing({ ...newProfile });
            }}
          >
            <Plus className="size-3.5" />
            New connection
          </Button>
        }
      />

      <div className="flex-1 overflow-y-auto px-6 py-6">
        <div className="mx-auto max-w-6xl space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-200"
            >
              {error}
            </div>
          )}

          {profiles.length === 0 ? (
            <EmptyStateCard
              icon={Cable}
              title="No model connections yet"
              description="Configure a local vLLM/llama.cpp server or a hosted OpenAI-compatible API endpoint to start running inference and LLM judges."
              action={
                <Button size="sm" onClick={() => setEditing({ ...newProfile })}>
                  <Plus className="size-3.5" />
                  Add connection
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {profiles.map((p) => (
                <Card key={p.id} className="justify-between">
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between gap-2">
                      <CardTitle className="truncate">{p.name}</CardTitle>
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {p.reasoning_mode}
                      </Badge>
                    </div>
                    <CardDescription className="font-mono text-xs text-foreground/80 truncate">
                      {p.model}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 pb-3 text-xs text-muted-foreground">
                    <div className="flex items-center gap-2 truncate">
                      <Server className="size-3.5 shrink-0" />
                      <span className="font-mono truncate">{p.base_url}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <KeyRound className="size-3.5 shrink-0" />
                      <span className="font-mono">{p.api_key_env ? `$${p.api_key_env}` : "No API key env"}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <SlidersHorizontal className="size-3.5 shrink-0" />
                      <span className="font-mono">{p.max_tokens_field}</span>
                    </div>
                  </CardContent>
                  <CardFooter className="justify-end gap-1.5 border-t border-border/70 pt-3">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setFormError("");
                        setEditing({ ...p });
                      }}
                    >
                      <Pencil className="size-3" />
                      Edit
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      aria-label={`Delete ${p.name}`}
                      onClick={() => setToDelete(p)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </CardFooter>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>

      <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <SheetContent className="sm:max-w-lg w-full">
          {editing && (
            <form onSubmit={(e) => void save(e)} className="flex flex-col h-full">
              <SheetHeader>
                <SheetTitle>{editing.id ? "Edit connection" : "New connection"}</SheetTitle>
                <SheetDescription>
                  Credentials are never stored here; enter only the server environment variable name.
                </SheetDescription>
              </SheetHeader>
              <SheetBody className="space-y-4">
                {formError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-700 dark:text-rose-200"
                  >
                    {formError}
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="conn-name">Name</Label>
                  <Input
                    id="conn-name"
                    required
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    placeholder="e.g. Local vLLM Qwen3"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="conn-url">Base URL</Label>
                  <Input
                    id="conn-url"
                    required
                    type="url"
                    className="font-mono text-xs"
                    value={editing.base_url}
                    onChange={(e) => setEditing({ ...editing, base_url: e.target.value })}
                    placeholder="http://127.0.0.1:8080/v1"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="conn-model">Model ID</Label>
                  <Input
                    id="conn-model"
                    required
                    className="font-mono text-xs"
                    value={editing.model}
                    onChange={(e) => setEditing({ ...editing, model: e.target.value })}
                    placeholder="Qwen/Qwen3-8B"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="conn-env">API Key Environment Variable (optional)</Label>
                  <Input
                    id="conn-env"
                    className="font-mono text-xs"
                    value={editing.api_key_env ?? ""}
                    onChange={(e) => setEditing({ ...editing, api_key_env: e.target.value || null })}
                    placeholder="OPENAI_API_KEY"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label>Max Tokens Field</Label>
                    <Select
                      value={editing.max_tokens_field}
                      onValueChange={(value) =>
                        setEditing({ ...editing, max_tokens_field: value as Profile["max_tokens_field"] })
                      }
                    >
                      <SelectTrigger className="font-mono text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="max_completion_tokens">max_completion_tokens</SelectItem>
                        <SelectItem value="max_tokens">max_tokens</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Reasoning Controls</Label>
                    <Select
                      value={editing.reasoning_mode}
                      onValueChange={(value) =>
                        setEditing({ ...editing, reasoning_mode: value as Profile["reasoning_mode"] })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="effort">Effort levels</SelectItem>
                        <SelectItem value="thinking">Thinking on/off</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {editing.reasoning_mode === "effort" ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="conn-efforts">Effort Values (comma-separated)</Label>
                      <Input
                        id="conn-efforts"
                        className="font-mono text-xs"
                        value={editing.effort_levels.join(", ")}
                        onChange={(e) =>
                          setEditing({ ...editing, effort_levels: e.target.value.split(",").map((x) => x.trim()) })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="conn-effort-path">Effort Request Path</Label>
                      <Input
                        id="conn-effort-path"
                        required
                        className="font-mono text-xs"
                        value={editing.effort_path}
                        onChange={(e) => setEditing({ ...editing, effort_path: e.target.value })}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label htmlFor="conn-thinking-path">Thinking Request Path</Label>
                    <Input
                      id="conn-thinking-path"
                      required
                      className="font-mono text-xs"
                      value={editing.thinking_path}
                      onChange={(e) => setEditing({ ...editing, thinking_path: e.target.value })}
                    />
                  </div>
                )}
              </SheetBody>
              <SheetFooter>
                <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
                <Button type="submit" loading={busy}>
                  Save connection
                </Button>
              </SheetFooter>
            </form>
          )}
        </SheetContent>
      </Sheet>

      <AlertDialog open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete connection "{toDelete?.name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              Existing inference runs retain their frozen connection snapshot and will not be affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={busy}
              onClick={() => void confirmDelete()}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
