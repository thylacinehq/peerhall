// A small JSON schema check, enough for job outputs. Model output that fails it is an error and is never stored or shown.
import type { JsonSchema } from './types.ts';

export function validate(value: unknown, s: JsonSchema, path = '$'): string | null {
  if (s.enum && !s.enum.some((e) => e === value)) return `${path}: not one of the allowed values`;
  switch (s.type) {
    case undefined: break;
    case 'null': if (value !== null) return `${path}: expected null`; break;
    case 'boolean': if (typeof value !== 'boolean') return `${path}: expected boolean`; break;
    case 'integer':
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) return `${path}: expected number`;
      if (s.type === 'integer' && !Number.isInteger(value)) return `${path}: expected integer`;
      if (s.minimum !== undefined && value < s.minimum) return `${path}: below minimum`;
      if (s.maximum !== undefined && value > s.maximum) return `${path}: above maximum`;
      break;
    case 'string':
      if (typeof value !== 'string') return `${path}: expected string`;
      if (s.minLength !== undefined && value.length < s.minLength) return `${path}: too short`;
      if (s.maxLength !== undefined && value.length > s.maxLength) return `${path}: too long`;
      break;
    case 'array':
      if (!Array.isArray(value)) return `${path}: expected array`;
      if (s.maxItems !== undefined && value.length > s.maxItems) return `${path}: too many items`;
      if (s.items) {
        for (let i = 0; i < value.length; i++) {
          const e = validate(value[i], s.items, `${path}[${i}]`);
          if (e) return e;
        }
      }
      break;
    case 'object': {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) return `${path}: expected object`;
      const o = value as Record<string, unknown>;
      for (const k of s.required ?? []) if (!(k in o)) return `${path}.${k}: missing`;
      for (const [k, v] of Object.entries(o)) {
        const sub = s.properties?.[k];
        if (sub) {
          const e = validate(v, sub, `${path}.${k}`);
          if (e) return e;
        } else if (s.additionalProperties === false) {
          return `${path}.${k}: not allowed`;
        }
      }
      break;
    }
  }
  return null;
}

/** Parse a model reply as JSON. Only a reply that is a JSON object (optionally in a ```json fence) counts. */
export function parseReply(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  return JSON.parse(t);
}
