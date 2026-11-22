import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { python } from "@codemirror/lang-python";
import { bracketMatching, HighlightStyle, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { Compartment, StateEffect, StateField } from "@codemirror/state";
import { Decoration, type DecorationSet, EditorView, keymap, lineNumbers } from "@codemirror/view";
import { tags } from "@lezer/highlight";
import { useEffect, useRef } from "react";
import { useTheme } from "./theme";

const themeExtension = (dark: boolean) => [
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
  ),
  syntaxHighlighting(
    HighlightStyle.define([
      { tag: tags.keyword, color: dark ? "#c4b5fd" : "#6d28d9" },
      { tag: tags.string, color: dark ? "#86efac" : "#15803d" },
      { tag: tags.comment, color: dark ? "#94a3b8" : "#64748b", fontStyle: "italic" },
      { tag: tags.number, color: dark ? "#fdba74" : "#c2410c" },
    ]),
  ),
];

const setDiagnostic = StateEffect.define<number | null>();
const diagnostics = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(decorations, transaction) {
    decorations = decorations.map(transaction.changes);
    for (const effect of transaction.effects) {
      if (effect.is(setDiagnostic)) {
        if (effect.value === null) decorations = Decoration.none;
        else {
          const line = Math.min(Math.max(effect.value, 1), transaction.state.doc.lines);
          decorations = Decoration.set(
            Decoration.line({ class: "cm-diagnostic-line" }).range(transaction.state.doc.line(line).from),
          );
        }
      }
    }
    return decorations;
  },
  provide: (field) => EditorView.decorations.from(field),
});

export function PythonEditor({
  label = "Python processor",
  value,
  diagnosticLine,
  onChange,
}: {
  label?: string;
  value: string;
  diagnosticLine: number | null;
  onChange: (value: string) => void;
}) {
  const { resolvedTheme } = useTheme();
  const theme = useRef(new Compartment());
  const initialTheme = useRef(resolvedTheme);
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  const initialDocument = useRef(value);
  const initialLabel = useRef(label);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (host.current === null) return;
    const editor = new EditorView({
      parent: host.current,
      doc: initialDocument.current,
      extensions: [
        lineNumbers(),
        EditorView.contentAttributes.of({ "aria-label": initialLabel.current }),
        history(),
        python(),
        theme.current.of(themeExtension(initialTheme.current === "dark")),
        bracketMatching(),
        indentUnit.of("    "),
        diagnostics,
        keymap.of([...defaultKeymap, ...historyKeymap]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) onChangeRef.current(update.state.doc.toString());
        }),
        EditorView.lineWrapping,
      ],
    });
    view.current = editor;
    return () => {
      editor.destroy();
      view.current = null;
    };
  }, []);

  useEffect(() => {
    view.current?.dispatch({ effects: theme.current.reconfigure(themeExtension(resolvedTheme === "dark")) });
  }, [resolvedTheme]);

  useEffect(() => {
    const editor = view.current;
    if (editor === null || editor.state.doc.toString() === value) return;
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: value } });
  }, [value]);

  useEffect(() => {
    const editor = view.current;
    if (editor !== null) editor.dispatch({ effects: setDiagnostic.of(diagnosticLine) });
  }, [diagnosticLine]);

  return <div className="bg-background min-h-44" ref={host} />;
}
