'use client';

import { useMemo } from 'react';

const secretExtension = ['air', 'byte', '_secret'].join('');
const hiddenExtension = ['air', 'byte', '_hidden'].join('');
type JsonSchema = {
  title?: string;
  description?: string;
  type?: string;
  format?: string;
  enum?: unknown[];
  default?: unknown;
  const?: unknown;
  required?: string[];
  properties?: Record<string, JsonSchema>;
  items?: JsonSchema;
  multiline?: boolean;
  minimum?: number;
  maximum?: number;
  oneOf?: JsonSchema[];
};

function orderedProperties(schema: JsonSchema) {
  const required = new Set(schema.required ?? []);
  return Object.entries(schema.properties ?? {})
    .filter(([, field]) => !(field as unknown as Record<string, unknown>)[hiddenExtension])
    .sort(([a, left], [b, right]) => {
      const lo = (left as JsonSchema & { order?: number }).order;
      const ro = (right as JsonSchema & { order?: number }).order;
      if (typeof lo === 'number' || typeof ro === 'number') {
        if (typeof lo !== 'number') return 1;
        if (typeof ro !== 'number') return -1;
        if (lo !== ro) return lo - ro;
      }
      if (required.has(a) !== required.has(b)) return required.has(a) ? -1 : 1;
      return a.localeCompare(b);
    });
}

export function initialSchemaValue(schema: JsonSchema): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, field] of orderedProperties(schema)) {
    if (field.default !== undefined) result[key] = field.default;
    else if (field.const !== undefined) result[key] = field.const;
    else if (field.type === 'object') result[key] = initialSchemaValue(field);
    else if (field.type === 'array') result[key] = [];
  }
  return result;
}

export function validateSchemaValue(schema: JsonSchema, value: Record<string, unknown>, path = ''): string[] {
  const errors: string[] = [];
  for (const key of schema.required ?? []) {
    const current = value[key];
    if (current === undefined || current === null || current === '') errors.push(`${path}${key} is required`);
  }
  for (const [key, field] of orderedProperties(schema)) {
    const current = value[key];
    if (current === undefined || current === null || current === '') continue;
    if (field.type === 'object' && typeof current === 'object' && !Array.isArray(current)) {
      errors.push(...validateSchemaValue(field, current as unknown as Record<string, unknown>, `${path}${key}.`));
    }
    if (field.type === 'integer' && !Number.isInteger(current)) errors.push(`${path}${key} must be an integer`);
    if (field.type === 'array' && !Array.isArray(current)) errors.push(`${path}${key} must be a JSON array`);
    if (field.type === 'object' && (typeof current !== 'object' || Array.isArray(current))) errors.push(`${path}${key} must be an object`);
    if (field.type === 'number' && (typeof current !== 'number' || !Number.isFinite(current))) errors.push(`${path}${key} must be a number`);
    if (field.type === 'boolean' && typeof current !== 'boolean') errors.push(`${path}${key} must be true or false`);
    if (field.enum && !field.enum.includes(current)) errors.push(`${path}${key} has an invalid value`);
  }
  return errors;
}

function Field({ name, schema, value, onChange, required }: {
  name: string; schema: JsonSchema; value: unknown;
  onChange: (value: unknown) => void; required: boolean;
}) {
  const label = schema.title || name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  const common = 'field mt-1';
  if (schema.type === 'object') {
    const objectValue = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as unknown as Record<string, unknown>;
    return <fieldset className="rounded-lg border p-3 space-y-3" style={{ borderColor: 'var(--line)' }}>
      <legend className="px-1 text-xs font-semibold">{label}{required ? ' *' : ''}</legend>
      {schema.description && <p className="text-xs muted">{schema.description}</p>}
      {orderedProperties(schema).map(([childName, child]) => <Field key={childName} name={childName} schema={child} value={objectValue[childName]} required={(schema.required ?? []).includes(childName)} onChange={next => onChange({ ...objectValue, [childName]: next })} />)}
    </fieldset>;
  }
  if (schema.type === 'boolean') return <label className="flex items-center gap-2 text-sm">
    <input type="checkbox" checked={Boolean(value)} onChange={e => onChange(e.target.checked)} />
    <span>{label}{required ? ' *' : ''}</span>
    {schema.description && <span className="text-xs muted">{schema.description}</span>}
  </label>;
  if (schema.enum?.length) return <label className="block text-xs font-semibold">{label}{required ? ' *' : ''}
    <select className={common} value={value === undefined ? '' : String(value)} onChange={e => onChange(e.target.value)}>
      <option value="">Select…</option>{schema.enum.map(option => <option key={String(option)} value={String(option)}>{String(option)}</option>)}
    </select>{schema.description && <span className="block text-xs muted mt-1">{schema.description}</span>}
  </label>;
  if (schema.type === 'array' || schema.oneOf?.length) {
    return <label className="block text-xs font-semibold">{label}{required ? ' *' : ''}
      <textarea className={common + ' min-h-20 font-mono text-xs'} value={typeof value === 'string' ? value : JSON.stringify(value ?? [], null, 2)} onChange={e => { try { onChange(JSON.parse(e.target.value)); } catch { onChange(e.target.value); } }} />
      <span className="block text-xs muted mt-1">{schema.description || 'Enter a valid JSON value.'}</span>
    </label>;
  }
  const inputType = (schema as unknown as Record<string, unknown>)[secretExtension] ? 'password' : schema.format === 'date' ? 'date' : schema.format === 'date-time' ? 'datetime-local' : schema.type === 'integer' || schema.type === 'number' ? 'number' : 'text';
  const stringValue = value === undefined || value === null ? '' : String(value);
  return <label className="block text-xs font-semibold">{label}{required ? ' *' : ''}
    {schema.multiline
      ? <textarea className={common + ' min-h-24'} value={stringValue} onChange={e => onChange(e.target.value)} />
      : <input className={common} type={inputType} min={schema.minimum} max={schema.maximum} step={schema.type === 'integer' ? 1 : schema.type === 'number' ? 'any' : undefined} value={stringValue} onChange={e => onChange(schema.type === 'integer' ? (e.target.value === '' ? '' : Number.parseInt(e.target.value, 10)) : schema.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)} />}
    {schema.description && <span className="block text-xs muted mt-1">{schema.description}</span>}
  </label>;
}

export function JsonSchemaForm({ schema, value, onChange }: {
  schema: JsonSchema; value: Record<string, unknown>;
  onChange: (value: Record<string, unknown>) => void;
}) {
  const properties = useMemo(() => orderedProperties(schema), [schema]);
  return <div className="space-y-3">
    {schema.description && <p className="text-xs muted">{schema.description}</p>}
    {properties.length ? properties.map(([name, field]) =>
      <Field key={name} name={name} schema={field} value={value[name]} required={(schema.required ?? []).includes(name)} onChange={next => onChange({ ...value, [name]: next })} />
    ) : <p className="text-sm muted">This connector has no supported form fields in its published specification.</p>}
  </div>;
}
