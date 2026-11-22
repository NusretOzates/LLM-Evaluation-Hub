import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { markdown } from "@codemirror/lang-markdown";
import { Compartment } from "@codemirror/state";
import { EditorView, keymap, lineNumbers } from "@codemirror/view";
import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "~/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { useTheme } from "../../shared/theme";

const editorTheme = (dark: boolean) =>
  EditorView.theme(
    {
      "&": {
        color: dark ? "#e5edf5" : "#18232d",
        backgroundColor: "transparent",
        minHeight: "170px",
      },
      ".cm-cursor": { borderLeftColor: dark ? "#e5edf5" : "#18232d" },
      ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": {
        backgroundColor: dark ? "rgba(96, 213, 205, 0.25)" : "rgba(8, 126, 130, 0.16)",
      },
    },
    { dark },
  );

export function PromptEditor({
  value,
  onChange,
  fields,
}: {
  value: string;
  onChange: (value: string) => void;
  fields: string[];
}) {
  const { resolvedTheme } = useTheme();
  const theme = useRef(new Compartment());
  const initialTheme = useRef(resolvedTheme);
  const initialDocument = useRef(value);
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const change = useRef(onChange);
  const [field, setField] = useState(fields[0] ?? "conversation");
  change.current = onChange;

  useEffect(() => {
    if (fields.length > 0 && !fields.includes(field)) {
      setField(fields[0] ?? "conversation");
    }
  }, [fields, field]);

  useEffect(() => {
    if (!host.current) return;
    const editor = new EditorView({
      parent: host.current,
      doc: initialDocument.current,
      extensions: [
        lineNumbers(),
        history(),
        markdown(),
        theme.current.of(editorTheme(initialTheme.current === "dark")),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        EditorView.contentAttributes.of({ "aria-label": "Judge prompt" }),
        EditorView.lineWrapping,
        EditorView.updateListener.of((update) => {
          if (update.docChanged) change.current(update.state.doc.toString());
        }),
      ],
    });
    view.current = editor;
    return () => {
      editor.destroy();
      view.current = null;
    };
  }, []);

  useEffect(() => {
    view.current?.dispatch({ effects: theme.current.reconfigure(editorTheme(resolvedTheme === "dark")) });
  }, [resolvedTheme]);

  useEffect(() => {
    const editor = view.current;
    if (editor && editor.state.doc.toString() !== value)
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: value } });
  }, [value]);

  const insert = () => {
    const editor = view.current;
    if (!editor || !field) return;
    const selection = editor.state.selection.main;
    const token = `{{${field}}}`;
    editor.dispatch({
      changes: { from: selection.from, to: selection.to, insert: token },
      selection: { anchor: selection.from + token.length },
    });
    editor.focus();
  };

  return (
    <div className="space-y-2.5">
      <div className="rounded-lg border border-border bg-background overflow-hidden" ref={host} />
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">Insert placeholder:</span>
        <Select value={field} onValueChange={setField}>
          <SelectTrigger className="w-60 h-8 text-xs font-mono">
            <SelectValue placeholder="Choose field" />
          </SelectTrigger>
          <SelectContent>
            {fields.map((name) => (
              <SelectItem key={name} value={name} className="font-mono text-xs">
                {`{{${name}}}`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="button" variant="outline" size="sm" onClick={insert}>
          <Plus className="size-3.5" />
          Insert at cursor
        </Button>
      </div>
    </div>
  );
}
