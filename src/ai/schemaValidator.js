// A small, strict JSON-schema validator for LLM output (R-QW-1.10).
//
// Why we wrote our own: model output is untrusted. We must check its shape
// before any other code uses it, and we want zero extra dependencies in the
// Forge bundle. We only need a small subset of JSON Schema, so this file is
// short enough to read in one sitting.
//
// Supported keywords:
//   type            "object" | "array" | "string" | "number" | "integer" |
//                   "boolean" | "null"
//   enum            list of allowed values (compared with ===)
//   object:         required, properties, additionalProperties (true/false)
//   array:          items, minItems, maxItems
//   string:         minLength, maxLength
// Annotation keywords ($schema, title, description) are accepted and ignored.
//
// Any OTHER keyword in a schema throws. That is deliberate: silently ignoring
// an unknown rule (for example "pattern") would let bad data pass as valid.
//
// Privacy note (R-QW-1.13): error messages contain only the path and the rule
// that failed, never the offending value, so they are safe to log.

// Keywords that carry no validation meaning.
const ANNOTATION_KEYWORDS = new Set(['$schema', 'title', 'description']);

// Keywords this validator knows how to enforce.
const SUPPORTED_KEYWORDS = new Set([
  'type',
  'enum',
  'required',
  'properties',
  'additionalProperties',
  'items',
  'minItems',
  'maxItems',
  'minLength',
  'maxLength',
]);

const KNOWN_TYPES = new Set([
  'object',
  'array',
  'string',
  'number',
  'integer',
  'boolean',
  'null',
]);

/**
 * Return true when `value` matches the JSON Schema type name.
 * Note: JSON "object" excludes arrays and null, and NaN/Infinity are not
 * valid JSON numbers.
 */
function matchesType(value, type) {
  switch (type) {
    case 'object':
      return value !== null && typeof value === 'object' && !Array.isArray(value);
    case 'array':
      return Array.isArray(value);
    case 'string':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'null':
      return value === null;
    default:
      return false;
  }
}

/**
 * Throw if the schema uses a keyword or type we do not support. This catches
 * developer mistakes early (in tests) instead of at runtime in production.
 */
function assertSupportedSchema(schema, path) {
  if (schema === null || typeof schema !== 'object' || Array.isArray(schema)) {
    throw new Error(`Invalid schema at ${path}: schema must be an object`);
  }
  for (const keyword of Object.keys(schema)) {
    if (!SUPPORTED_KEYWORDS.has(keyword) && !ANNOTATION_KEYWORDS.has(keyword)) {
      throw new Error(`Unsupported schema keyword "${keyword}" at ${path}`);
    }
  }
  if (schema.type !== undefined && !KNOWN_TYPES.has(schema.type)) {
    throw new Error(`Unsupported schema type at ${path}`);
  }
}

/**
 * Recursively validate `value` against `schema`, pushing messages to `errors`.
 *
 * @param {object} schema
 * @param {unknown} value
 * @param {string} path JSON-path-like location, e.g. "$.questions[0].text"
 * @param {string[]} errors Output list of human-readable problems.
 */
function validateNode(schema, value, path, errors) {
  assertSupportedSchema(schema, path);

  // 1. Type check. If the type is wrong, deeper checks make no sense.
  if (schema.type !== undefined && !matchesType(value, schema.type)) {
    errors.push(`${path}: expected type ${schema.type}`);
    return;
  }

  // 2. Enum check.
  if (schema.enum !== undefined && !schema.enum.includes(value)) {
    errors.push(`${path}: value is not one of the allowed enum values`);
  }

  // 3. Object rules. We key off the actual value so a schema without "type"
  //    still enforces its object keywords on objects.
  if (matchesType(value, 'object')) {
    const properties = schema.properties || {};

    for (const key of schema.required || []) {
      if (!Object.prototype.hasOwnProperty.call(value, key)) {
        errors.push(`${path}: missing required property "${key}"`);
      }
    }

    for (const key of Object.keys(value)) {
      if (Object.prototype.hasOwnProperty.call(properties, key)) {
        validateNode(properties[key], value[key], `${path}.${key}`, errors);
      } else if (schema.additionalProperties === false) {
        // Strict mode: the model may not invent extra fields.
        errors.push(`${path}: unexpected property "${key}"`);
      }
    }
  }

  // 4. Array rules.
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push(`${path}: must have at least ${schema.minItems} items`);
    }
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      errors.push(`${path}: must have at most ${schema.maxItems} items`);
    }
    if (schema.items !== undefined) {
      value.forEach((item, index) => {
        validateNode(schema.items, item, `${path}[${index}]`, errors);
      });
    }
  }

  // 5. String rules. Length counts UTF-16 code units, like JS `.length`.
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      errors.push(`${path}: must be at least ${schema.minLength} characters`);
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      errors.push(`${path}: must be at most ${schema.maxLength} characters`);
    }
  }
}

/**
 * Validate a value against a schema from the supported subset.
 *
 * Never throws for bad DATA (that is reported in `errors`). It throws only
 * when the SCHEMA itself uses something unsupported, which is a code bug.
 *
 * @param {object} schema The strict JSON schema for the AI task.
 * @param {unknown} value The parsed model output.
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateAgainstSchema(schema, value) {
  const errors = [];
  validateNode(schema, value, '$', errors);
  return { valid: errors.length === 0, errors };
}
