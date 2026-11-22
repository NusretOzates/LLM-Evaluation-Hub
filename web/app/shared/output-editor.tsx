import { Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "~/components/ui/select";
import { Textarea } from "~/components/ui/textarea";
import type { JsonValue } from "../catalog-types";
import type { Output } from "../features/inference/api";

type Schema = Record<string, JsonValue>;
const isObject = (value: unknown): value is Schema =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const keys = new Set(["type", "properties", "required", "additionalProperties", "items", "description", "enum"]);

export function visualReason(schema: Schema): string | null {
  for (const key of Object.keys(schema)) if (!keys.has(key)) return `“${key}” is not supported by the visual editor.`;
  const type = schema.type;
  const types = Array.isArray(type) ? type : [type];
  if (
    types.length > 2 ||
    types.filter((v) => v !== "null").length !== 1 ||
    !types.every((v) => ["object", "array", "string", "number", "integer", "boolean", "null"].includes(String(v)))
  )
    return "This type is not supported by the visual editor.";
  const base = types.find((v) => v !== "null");
  if (base !== "object" && ["properties", "required", "additionalProperties"].some((k) => k in schema))
    return "Object keywords on a non-object cannot be edited visually.";
  if (base !== "array" && "items" in schema) return "Items on a non-array cannot be edited visually.";
  if (
    base === "object" &&
    Array.isArray(schema.required) &&
    isObject(schema.properties) &&
    schema.required.some(
      (k) => typeof k !== "string" || !Object.hasOwn(isObject(schema.properties) ? schema.properties : {}, k),
    )
  )
    return "Required includes a property not present in properties.";
  if (schema.description !== undefined && typeof schema.description !== "string") return "Description must be text.";
  if (schema.enum !== undefined && !Array.isArray(schema.enum)) return "Enum must be an array.";
  if (base === "object") {
    if (schema.properties !== undefined && !isObject(schema.properties)) return "Object properties must be an object.";
    if (
      schema.required !== undefined &&
      (!Array.isArray(schema.required) || !schema.required.every((x) => typeof x === "string"))
    )
      return "Required must be a list of names.";
    if (
      schema.additionalProperties !== undefined &&
      schema.additionalProperties !== false &&
      schema.additionalProperties !== true
    )
      return "Schema-valued additionalProperties is not supported visually.";
    for (const child of Object.values(isObject(schema.properties) ? schema.properties : {})) {
      if (!isObject(child)) return "Boolean schemas are not supported visually.";
      const reason = visualReason(child);
      if (reason) return reason;
    }
  } else if (base === "array") {
    if (!isObject(schema.items)) return "Arrays need one item schema for visual editing.";
    return visualReason(schema.items);
  }
  return null;
}

const initialSchema: Schema = { type: "object", properties: {}, required: [], additionalProperties: false };

export function OutputEditor({
  value,
  onChange,
  onValidityChange,
  schemaOnly = false,
}: {
  value: Output;
  onChange: (v: Output) => void;
  onValidityChange?: (valid: boolean) => void;
  schemaOnly?: boolean;
}) {
  const [tab, setTab] = useState<"visual" | "json">("visual");
  const [text, setText] = useState(() => JSON.stringify(value.schema ?? initialSchema, null, 2));
  const [error, setError] = useState("");
  const [invalidDrafts, setInvalidDrafts] = useState<string[]>([]);
  const reportDraft = useCallback((id: string, valid: boolean) => {
    setInvalidDrafts((old) =>
      valid ? (old.includes(id) ? old.filter((x) => x !== id) : old) : old.includes(id) ? old : [...old, id],
    );
  }, []);
  const id = useId();
  const emitted = useRef(JSON.stringify(value.schema));
  useEffect(() => {
    const incoming = JSON.stringify(value.schema);
    if (incoming !== emitted.current) {
      setText(JSON.stringify(value.schema ?? initialSchema, null, 2));
      setError("");
      emitted.current = incoming;
    }
  }, [value.schema]);

  const schema = value.schema ?? initialSchema;
  const reason = visualReason(schema);
  useEffect(() => {
    onValidityChange?.(
      value.kind !== "json_schema" ||
        (!error && invalidDrafts.length === 0 && !!value.schema && (!value.strict || !strictReason(value.schema))),
    );
  }, [value, error, invalidDrafts, onValidityChange]);

  function updateSchema(next: Schema) {
    emitted.current = JSON.stringify(next);
    onChange({ ...value, schema: next });
    setText(JSON.stringify(next, null, 2));
    setError("");
  }

  function updateText(next: string) {
    setText(next);
    try {
      const parsed: unknown = JSON.parse(next);
      if (!isObject(parsed) || parsed.type !== "object")
        throw new Error("The schema must be a JSON object with type object.");
      emitted.current = JSON.stringify(parsed);
      onChange({ ...value, schema: parsed });
      onValidityChange?.(true);
      setError("");
    } catch (e) {
      onValidityChange?.(false);
      setError(e instanceof Error ? e.message : "Invalid JSON");
    }
  }

  return (
    <div className="space-y-3 min-w-0">
      {!schemaOnly && (
        <div className="space-y-1.5 max-w-xs">
          <Label htmlFor={`${id}-kind`}>Output format</Label>
          <Select
            value={value.kind}
            onValueChange={(next) =>
              onChange({
                ...value,
                kind: next as Output["kind"],
                schema: next === "json_schema" ? schema : value.schema,
              })
            }
          >
            <SelectTrigger id={`${id}-kind`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="text">Plain text</SelectItem>
              <SelectItem value="json_object">JSON object</SelectItem>
              <SelectItem value="json_schema">JSON Schema (Structured)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      {value.kind === "json_schema" && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <Checkbox
                checked={value.strict}
                disabled={schemaOnly}
                onCheckedChange={(checked) => onChange({ ...value, strict: Boolean(checked) })}
              />
              <span>Strict mode</span>
            </label>

            <div className="inline-flex rounded-lg bg-muted p-0.5">
              <button
                type="button"
                aria-pressed={tab === "visual"}
                onClick={() => setTab("visual")}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  tab === "visual"
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Visual
              </button>
              <button
                type="button"
                disabled={invalidDrafts.length > 0}
                aria-pressed={tab === "json"}
                onClick={() => setTab("json")}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                  tab === "json"
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                JSON
              </button>
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            Strict mode requires every property and closed objects. Use Allow null for optional fields.
          </p>

          {value.strict && value.schema && strictReason(value.schema) && (
            <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
              {strictReason(value.schema)}
            </p>
          )}

          {tab === "json" ? (
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-json`}>JSON Schema</Label>
              <Textarea
                id={`${id}-json`}
                className="font-mono text-xs min-h-48"
                value={text}
                onChange={(e) => updateText(e.target.value)}
                aria-invalid={!!error}
              />
              {error && (
                <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                  {error}
                </p>
              )}
            </div>
          ) : error || reason ? (
            <p role="status" className="text-xs text-muted-foreground rounded-md border border-border bg-muted/40 p-3">
              Visual editing is unavailable: {error || reason} Use the JSON tab to edit it.
            </p>
          ) : (
            <div className="space-y-3">
              <details className="rounded-lg border border-border bg-muted/20 px-3 py-2">
                <summary className="cursor-pointer text-xs font-medium text-muted-foreground select-none">
                  Output description (optional)
                </summary>
                <div className="pt-2 space-y-1">
                  <Input
                    value={typeof schema.description === "string" ? schema.description : ""}
                    onChange={(e) => updateSchema({ ...schema, description: e.target.value })}
                    placeholder="Describe the whole structured response for the model"
                  />
                </div>
              </details>
              <SchemaFields
                schema={schema}
                onChange={updateSchema}
                strict={value.strict}
                onValidityChange={reportDraft}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

type DraftReporter = (id: string, valid: boolean) => void;
const schemaTypes = ["string", "number", "integer", "boolean", "object", "array"];

function typeOf(schema: Schema) {
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  return String(types.find((item) => item !== "null") ?? "string");
}

function changeType(schema: Schema, type: string): Schema {
  const nullable = Array.isArray(schema.type) && schema.type.includes("null");
  const result: Schema = { type: nullable ? [type, "null"] : type };
  if (typeof schema.description === "string") result.description = schema.description;
  if (type === "object") Object.assign(result, { properties: {}, required: [], additionalProperties: false });
  if (type === "array") result.items = { type: "string" };
  return result;
}

function SchemaFields({
  schema,
  onChange,
  strict,
  onValidityChange,
}: {
  schema: Schema;
  onChange: (schema: Schema) => void;
  strict: boolean;
  onValidityChange: DraftReporter;
}) {
  const properties = isObject(schema.properties) ? schema.properties : {};
  const required = Array.isArray(schema.required) ? schema.required : [];
  const entries = Object.entries(properties);

  function add() {
    let name = "field";
    let n = 2;
    while (Object.hasOwn(properties, name)) name = `field${n++}`;
    onChange({
      ...schema,
      properties: { ...properties, [name]: { type: "string" } },
      required: strict ? [...required, name] : required,
    });
  }

  return (
    <div className="space-y-2.5 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold">Fields</span>
          <Badge variant="secondary" className="font-mono text-[10px]">
            {entries.length}
          </Badge>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={add}>
          <Plus className="size-3.5" />
          Add field
        </Button>
      </div>
      {entries.length === 0 && (
        <p className="text-xs text-muted-foreground rounded-lg border border-dashed border-border p-4 text-center">
          No fields yet. Add a field to define the structured response.
        </p>
      )}
      {entries.map(
        ([name, child]) =>
          isObject(child) && (
            <FieldCard
              key={name}
              name={name}
              schema={child}
              required={required.includes(name)}
              strict={strict}
              onValidityChange={onValidityChange}
              onRename={(nextName) => {
                if (!nextName || (nextName !== name && Object.hasOwn(properties, nextName))) return false;
                onChange({
                  ...schema,
                  properties: Object.fromEntries(entries.map(([key, val]) => [key === name ? nextName : key, val])),
                  required: required.map((key) => (key === name ? nextName : key)),
                });
                return true;
              }}
              isValidName={(nextName) => !!nextName && (nextName === name || !Object.hasOwn(properties, nextName))}
              onRequired={(checked) =>
                onChange({
                  ...schema,
                  required: checked ? [...required, name] : required.filter((key) => key !== name),
                })
              }
              onChange={(next) => onChange({ ...schema, properties: { ...properties, [name]: next } })}
              onRemove={() => {
                const next = { ...properties };
                delete next[name];
                onChange({ ...schema, properties: next, required: required.filter((key) => key !== name) });
              }}
            />
          ),
      )}
    </div>
  );
}

function FieldCard({
  name,
  schema,
  required,
  strict,
  onValidityChange,
  onRename,
  isValidName,
  onRequired,
  onChange,
  onRemove,
}: {
  name: string;
  schema: Schema;
  required: boolean;
  strict: boolean;
  onValidityChange: DraftReporter;
  onRename: (name: string) => boolean;
  isValidName: (name: string) => boolean;
  onRequired: (checked: boolean) => void;
  onChange: (schema: Schema) => void;
  onRemove: () => void;
}) {
  const type = typeOf(schema);
  return (
    <div className="rounded-lg border border-border bg-card p-3 space-y-2.5 min-w-0">
      <div className="grid grid-cols-1 sm:grid-cols-[minmax(120px,2fr)_minmax(110px,1fr)_auto_auto_auto] gap-2.5 items-end">
        <PropertyName name={name} onCommit={onRename} isValid={isValidName} onValidityChange={onValidityChange} />
        <TypeSelect schema={schema} onChange={onChange} label="Type" />
        <label className="inline-flex items-center gap-1.5 h-9 text-xs cursor-pointer">
          <Checkbox checked={required} onCheckedChange={(c) => onRequired(Boolean(c))} />
          Required
        </label>
        <label className="inline-flex items-center gap-1.5 h-9 text-xs cursor-pointer">
          <Checkbox
            checked={Array.isArray(schema.type) && schema.type.includes("null")}
            onCheckedChange={(c) => onChange({ ...schema, type: c ? [type, "null"] : type })}
          />
          Nullable
        </label>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground hover:text-destructive"
          aria-label={`Delete field ${name}`}
          onClick={onRemove}
        >
          <Trash2 className="size-4" />
        </Button>
      </div>
      <FieldSettings schema={schema} onChange={onChange} onValidityChange={onValidityChange} />
      {type === "object" && (
        <div className="pl-3 ml-1 border-l-2 border-border space-y-2 pt-1">
          <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">Object fields</span>
          <SchemaFields schema={schema} onChange={onChange} strict={strict} onValidityChange={onValidityChange} />
        </div>
      )}
      {type === "array" && isObject(schema.items) && (
        <ArrayItems
          schema={schema.items}
          onChange={(items) => onChange({ ...schema, items })}
          strict={strict}
          onValidityChange={onValidityChange}
        />
      )}
    </div>
  );
}

function TypeSelect({
  schema,
  onChange,
  label,
}: {
  schema: Schema;
  onChange: (schema: Schema) => void;
  label: string;
}) {
  return (
    <div className="space-y-1">
      <Label className="text-[11px] text-muted-foreground">{label}</Label>
      <Select value={typeOf(schema)} onValueChange={(v) => onChange(changeType(schema, v))}>
        <SelectTrigger className="h-9 text-xs font-mono">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {schemaTypes.map((type) => (
            <SelectItem key={type} value={type} className="font-mono text-xs">
              {type}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function FieldSettings({
  schema,
  onChange,
  onValidityChange,
}: {
  schema: Schema;
  onChange: (schema: Schema) => void;
  onValidityChange: DraftReporter;
}) {
  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-muted-foreground hover:text-foreground select-none">
        Description & allowed values
      </summary>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
        <div className="space-y-1">
          <Label className="text-[11px] text-muted-foreground">Description</Label>
          <Input
            value={typeof schema.description === "string" ? schema.description : ""}
            onChange={(e) => {
              const next = { ...schema };
              if (e.target.value) next.description = e.target.value;
              else delete next.description;
              onChange(next);
            }}
          />
        </div>
        {!["object", "array"].includes(typeOf(schema)) && (
          <EnumEditor
            value={schema.enum}
            onValidityChange={onValidityChange}
            onChange={(value) => {
              const next = { ...schema };
              if (value === undefined) delete next.enum;
              else next.enum = value;
              onChange(next);
            }}
          />
        )}
      </div>
    </details>
  );
}

function ArrayItems({
  schema,
  onChange,
  strict,
  onValidityChange,
}: {
  schema: Schema;
  onChange: (schema: Schema) => void;
  strict: boolean;
  onValidityChange: DraftReporter;
}) {
  const type = typeOf(schema);
  return (
    <div className="pl-3 ml-1 border-l-2 border-border space-y-2 pt-1">
      <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">Array items</span>
      <div className="flex items-end gap-3 flex-wrap">
        <div className="w-44">
          <TypeSelect schema={schema} onChange={onChange} label="Item type" />
        </div>
        <label className="inline-flex items-center gap-1.5 h-9 text-xs cursor-pointer">
          <Checkbox
            checked={Array.isArray(schema.type) && schema.type.includes("null")}
            onCheckedChange={(c) => onChange({ ...schema, type: c ? [type, "null"] : type })}
          />
          Nullable
        </label>
      </div>
      <FieldSettings schema={schema} onChange={onChange} onValidityChange={onValidityChange} />
      {type === "object" && (
        <SchemaFields schema={schema} onChange={onChange} strict={strict} onValidityChange={onValidityChange} />
      )}
      {type === "array" && isObject(schema.items) && (
        <ArrayItems
          schema={schema.items}
          onChange={(items) => onChange({ ...schema, items })}
          strict={strict}
          onValidityChange={onValidityChange}
        />
      )}
    </div>
  );
}

export function strictReason(schema: Schema): string | null {
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  if (types.includes("object")) {
    if (schema.additionalProperties !== false)
      return "Strict mode requires additionalProperties: false on each object.";
    const properties = isObject(schema.properties) ? schema.properties : {};
    const required = Array.isArray(schema.required) ? schema.required : [];
    if (Object.keys(properties).some((key) => !required.includes(key)))
      return "Strict mode requires every property. Mark optional values required and nullable.";
    for (const child of Object.values(properties))
      if (isObject(child)) {
        const reason = strictReason(child);
        if (reason) return reason;
      }
  }
  if (types.includes("array") && isObject(schema.items)) return strictReason(schema.items);
  return null;
}

function PropertyName({
  name,
  onCommit,
  isValid,
  onValidityChange,
}: {
  name: string;
  onCommit: (value: string) => boolean;
  isValid: (value: string) => boolean;
  onValidityChange: (id: string, valid: boolean) => void;
}) {
  const id = useId();
  useEffect(() => () => onValidityChange(id, true), [id, onValidityChange]);
  const [draft, setDraft] = useState(name);
  const [error, setError] = useState(false);
  return (
    <div className="space-y-1">
      <Label className="text-[11px] text-muted-foreground">Field name</Label>
      <Input
        className="font-mono text-xs"
        value={draft}
        aria-invalid={error}
        onChange={(e) => {
          setDraft(e.target.value);
          onValidityChange(id, isValid(e.target.value));
        }}
        onBlur={() => {
          if (!onCommit(draft)) setError(true);
          else setError(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
      />
      {error && <span className="text-[11px] text-rose-600 dark:text-rose-400">Unique, non-empty name required.</span>}
    </div>
  );
}

function EnumEditor({
  value,
  onChange,
  onValidityChange,
}: {
  value: JsonValue | undefined;
  onChange: (value: JsonValue[] | undefined) => void;
  onValidityChange: (id: string, valid: boolean) => void;
}) {
  const id = useId();
  useEffect(() => () => onValidityChange(id, true), [id, onValidityChange]);
  const [draft, setDraft] = useState(value === undefined ? "" : JSON.stringify(value));
  const [error, setError] = useState(false);
  function commit() {
    try {
      if (!draft.trim()) {
        onChange(undefined);
        setError(false);
        return;
      }
      const parsed: unknown = JSON.parse(draft);
      if (!Array.isArray(parsed)) throw new Error();
      onChange(parsed);
      setError(false);
    } catch {
      setError(true);
    }
  }
  return (
    <div className="space-y-1">
      <Label className="text-[11px] text-muted-foreground">Allowed values (JSON array)</Label>
      <Input
        className="font-mono text-xs"
        value={draft}
        aria-invalid={error}
        onChange={(e) => {
          setDraft(e.target.value);
          try {
            const v: unknown = e.target.value.trim() ? JSON.parse(e.target.value) : [];
            onValidityChange(id, Array.isArray(v));
          } catch {
            onValidityChange(id, false);
          }
        }}
        onBlur={commit}
        placeholder={'["low", "high"]'}
      />
      {error && <span className="text-[11px] text-rose-600 dark:text-rose-400">Enter a valid JSON array.</span>}
    </div>
  );
}
