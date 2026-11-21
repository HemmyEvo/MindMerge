/**
 * Input validation for MCP / Rovo tool payloads (R-MCP-2.2).
 *
 * Why hand-written: Forge action inputs are extracted by an LLM, so values can
 * be missing, the wrong type, or huge. Each tool declares a small schema and
 * `parseInput` returns a clean object containing ONLY the declared fields, or
 * throws an INVALID_INPUT AppError. No extra dependency is needed.
 *
 * Schema field spec:
 *   { type: 'string' | 'integer' | 'number' | 'boolean',
 *     required: boolean,
 *     maxLength?: number,   // strings only, default MAX_INPUT_LENGTH
 *     allowLong?: boolean,  // strings only, lets maxLength exceed MAX_INPUT_LENGTH
 *     pattern?: RegExp,     // strings only
 *     normalize?: (v) => v } // strings only, applied after trimming
 */
import { AppError, ErrorCodes } from '../lib/errors';

/** No single text input may be longer than this (R-MCP-2.2). */
export const MAX_INPUT_LENGTH = 4000;

/** Jira issue key such as SHOP-123. Upper-cased before matching. */
const ISSUE_KEY_PATTERN = /^[A-Z][A-Z0-9_]+-[1-9][0-9]*$/;

/** Reusable field spec: every tool needs a valid `issueKey`. */
export const issueKeyField = Object.freeze({
  type: 'string',
  required: true,
  maxLength: 255,
  pattern: ISSUE_KEY_PATTERN,
  normalize: (value) => value.toUpperCase(),
});

function invalid(message) {
  return new AppError(ErrorCodes.INVALID_INPUT, message);
}

function parseField(name, spec, value) {
  const missing = value === undefined || value === null || value === '';
  if (missing) {
    if (spec.required) throw invalid(`"${name}" is required.`);
    return undefined;
  }

  switch (spec.type) {
    case 'string': {
      if (typeof value !== 'string') throw invalid(`"${name}" must be text.`);
      // Normal fields never exceed 4,000 characters. Only a field that opts in with
      // `allowLong: true` (the report_tests JSON list) may use its own larger maxLength.
      const limit = spec.allowLong
        ? spec.maxLength || MAX_INPUT_LENGTH
        : Math.min(spec.maxLength || MAX_INPUT_LENGTH, MAX_INPUT_LENGTH);
      let text = value.trim();
      if (text.length === 0) {
        if (spec.required) throw invalid(`"${name}" is required.`);
        return undefined;
      }
      if (text.length > limit) throw invalid(`"${name}" is too long (maximum ${limit} characters).`);
      if (spec.normalize) text = spec.normalize(text);
      if (spec.pattern && !spec.pattern.test(text)) throw invalid(`"${name}" has an invalid format.`);
      return text;
    }
    case 'integer':
      if (!Number.isInteger(value)) throw invalid(`"${name}" must be a whole number.`);
      return value;
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) throw invalid(`"${name}" must be a number.`);
      return value;
    case 'boolean':
      if (typeof value !== 'boolean') throw invalid(`"${name}" must be true or false.`);
      return value;
    default:
      // A wrong schema is a programmer error, not a caller error.
      throw new Error(`Unknown schema type for "${name}".`);
  }
}

/**
 * Validates `payload` against `fields` and returns only the declared fields.
 * Anything else in the payload (for example `payload.context`, or a made-up
 * `accountId`) is dropped.
 */
export function parseInput(fields, payload) {
  if (payload === undefined || payload === null) payload = {};
  if (typeof payload !== 'object' || Array.isArray(payload)) throw invalid('Input must be an object.');

  const input = {};
  for (const [name, spec] of Object.entries(fields)) {
    const value = parseField(name, spec, payload[name]);
    if (value !== undefined) input[name] = value;
  }
  return input;
}

/** Wraps a field map in an object with `parse`, matching the design sketch (`schema.parse(payload)`). */
export function defineSchema(fields) {
  return Object.freeze({ fields, parse: (payload) => parseInput(fields, payload) });
}

/** Schema for tools that only need an issue key. Later tasks add the rest. */
export const issueKeySchema = defineSchema({ issueKey: issueKeyField });
