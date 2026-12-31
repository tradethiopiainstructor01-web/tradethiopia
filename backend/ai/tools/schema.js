// A small validator for the JSON Schema subset tool inputs use
// (object, string, integer, number, boolean, array of simple values;
// enum, minLength, maxLength, pattern, minimum, maximum, minItems, maxItems).
// The same schema is sent to the model, so there is one source of truth.

const fail = (path, message) => ({ ok: false, error: `${path || 'input'} ${message}` });

const validateValue = (schema, value, path) => {
  if (value === undefined || value === null) return { ok: true, value: undefined };
  switch (schema.type) {
    case 'string': {
      if (typeof value !== 'string') return fail(path, 'must be text');
      const v = value.trim();
      if (schema.enum && !schema.enum.includes(v)) return fail(path, `must be one of: ${schema.enum.join(', ')}`);
      if (schema.maxLength && v.length > schema.maxLength) return fail(path, `must be at most ${schema.maxLength} characters`);
      if (v && schema.minLength && v.length < schema.minLength) return fail(path, `must be at least ${schema.minLength} characters`);
      if (v && schema.pattern && !new RegExp(schema.pattern).test(v)) return fail(path, 'is not in the right format');
      if (v && schema.format === 'date' && Number.isNaN(Date.parse(`${v}T00:00:00Z`))) return fail(path, 'is not a real date');
      return { ok: true, value: v };
    }
    case 'integer':
    case 'number': {
      const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
      if (typeof n !== 'number' || !Number.isFinite(n)) return fail(path, 'must be a number');
      if (schema.type === 'integer' && !Number.isInteger(n)) return fail(path, 'must be a whole number');
      if (schema.minimum !== undefined && n < schema.minimum) return fail(path, `must be at least ${schema.minimum}`);
      if (schema.maximum !== undefined && n > schema.maximum) return fail(path, `must be at most ${schema.maximum}`);
      return { ok: true, value: n };
    }
    case 'boolean':
      if (typeof value !== 'boolean') return fail(path, 'must be true or false');
      return { ok: true, value };
    case 'array': {
      if (!Array.isArray(value)) return fail(path, 'must be a list');
      if (schema.maxItems && value.length > schema.maxItems) return fail(path, `must have at most ${schema.maxItems} items`);
      if (schema.minItems && value.length < schema.minItems) return fail(path, `must have at least ${schema.minItems} items`);
      const out = [];
      for (let i = 0; i < value.length; i += 1) {
        const r = validateValue(schema.items || { type: 'string' }, value[i], `${path}[${i}]`);
        if (!r.ok) return r;
        if (r.value !== undefined) out.push(r.value);
      }
      return { ok: true, value: out };
    }
    case 'object':
      return validateObject(schema, value, path);
    default:
      return fail(path, 'has an unsupported type');
  }
};

const validateObject = (schema, value, path = '') => {
  if (typeof value !== 'object' || Array.isArray(value)) return fail(path, 'must be an object');
  const props = schema.properties || {};
  const out = {};
  for (const key of Object.keys(value)) {
    if (!props[key]) return fail(path ? `${path}.${key}` : key, 'is not a known field');
  }
  for (const [key, sub] of Object.entries(props)) {
    const r = validateValue(sub, value[key], path ? `${path}.${key}` : key);
    if (!r.ok) return r;
    if (r.value !== undefined && r.value !== '') out[key] = r.value;
  }
  for (const key of schema.required || []) {
    if (out[key] === undefined) return fail(path ? `${path}.${key}` : key, 'is required');
  }
  if (schema.anyOfRequired && !schema.anyOfRequired.some((k) => out[k] !== undefined)) {
    return fail(path, `needs one of: ${schema.anyOfRequired.join(', ')}`);
  }
  return { ok: true, value: out };
};

const validate = (schema, input) => validateObject(schema || { type: 'object', properties: {} }, input || {}, '');

// The schema as sent to the model: our own keywords removed.
const forModel = (schema) => {
  const { anyOfRequired, ...rest } = schema || { type: 'object', properties: {} };
  return rest;
};

module.exports = { validate, forModel };
