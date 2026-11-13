// AI Gateway: the single entry point for every AI task (R-QW-1.1).
//
// Callers (workers, services) never talk to a model directly. They call
//     runAiTask('questionWriter', input)
// and always get back `{ data, meta }`. This file enforces, in one place:
//   - versioned prompt templates (id + version recorded in meta)  R-QW-1.2
//   - provider order: Forge LLM first, then OpenAI / Gemini        R-QW-1.3/4
//   - temperature 0 and zero tools                                 R-QW-1.6/9
//   - JSON parsing + strict schema validation                      R-QW-1.10
//   - exactly one repair retry                                     R-QW-1.11
//   - a safe task fallback with `fallback: true`                   R-QW-1.12
//
// Flow:
//   load task -> build prompt -> try providers in order -> parse JSON ->
//   validate -> (invalid? retry once with a repair note) -> fallback
//
// Contract: this function NEVER throws for model problems (bad JSON, schema
// failures, providers down). It returns the task fallback instead, so a
// background worker can keep going. Only programmer errors (an unknown task
// name) throw, because those are bugs we want to see in tests.

import { createForgeLlmProvider } from './providers/forgeLlm.js';
import { createOpenAiProvider } from './providers/openai.js';
import { createGeminiProvider } from './providers/gemini.js';
import { isProviderUnavailable } from './providers/providerTypes.js';
import { validateAgainstSchema } from './schemaValidator.js';
import { logAiEvent, startTimer } from './safeLog.js';

// ---------------------------------------------------------------------------
// Task registry
// ---------------------------------------------------------------------------
// A task definition looks like:
//   {
//     name: 'questionWriter',
//     prompt: { id, version, system, buildUser(input) },
//     schema: { ...strict JSON schema... },
//     fallback(input) -> data   // safe value, must itself be schema-shaped
//     validate(data, input) -> { valid, errors }   // OPTIONAL extra check
//   }
// `validate` runs after the schema passes. Its `errors` go into the repair
// note, so they must name labels/paths only, never customer text.
// Later specs (comparison, example drafter, ...) register their own tasks.
// A Map keeps lookups simple and lets tests inject a private registry.
const defaultRegistry = new Map();

/**
 * Register a task definition so runAiTask can find it by name.
 *
 * @param {object} taskDef See the shape above.
 * @param {Map<string, object>} [registry] Defaults to the shared registry.
 */
export function registerTask(taskDef, registry = defaultRegistry) {
  const valid =
    taskDef &&
    typeof taskDef.name === 'string' &&
    taskDef.prompt &&
    typeof taskDef.prompt.system === 'string' &&
    typeof taskDef.prompt.buildUser === 'function' &&
    taskDef.prompt.id !== undefined &&
    taskDef.prompt.version !== undefined &&
    taskDef.schema &&
    typeof taskDef.fallback === 'function';
  if (!valid) {
    throw new Error('registerTask: task definition is missing required fields');
  }
  registry.set(taskDef.name, taskDef);
}

// ---------------------------------------------------------------------------
// Providers
// ---------------------------------------------------------------------------
/**
 * Default provider order. Forge LLM keeps data inside Atlassian, so it goes
 * first. The external providers throw ProviderUnavailableError when their
 * encrypted API key is not set, so listing them here is safe: the gateway
 * simply skips whichever ones are not configured.
 */
export function getDefaultProviders() {
  return [createForgeLlmProvider(), createOpenAiProvider(), createGeminiProvider()];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
/**
 * Parse model text as JSON. Models often wrap JSON in ```json fences even when
 * told not to, so we strip one surrounding fence before parsing.
 *
 * @param {string} text
 * @returns {{ ok: true, value: unknown } | { ok: false }}
 */
export function parseJsonLenient(text) {
  if (typeof text !== 'string') {
    return { ok: false };
  }
  let candidate = text.trim();
  const fence = candidate.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fence) {
    candidate = fence[1];
  }
  try {
    return { ok: true, value: JSON.parse(candidate) };
  } catch (err) {
    return { ok: false };
  }
}

/**
 * Build the trusted system text: the template rules plus the output schema.
 * The schema is trusted (it is our code), so it may live in the system text.
 */
function buildSystem(taskDef) {
  return `${taskDef.prompt.system}\n\nOutput JSON schema:\n${JSON.stringify(taskDef.schema)}`;
}

/**
 * Ask providers in order until one answers. A ProviderUnavailableError moves
 * us to the next provider; any other error is a bug and is rethrown (we only
 * swallow "unavailable").
 *
 * @returns {Promise<{ text: string, provider: string } | null>} null when
 *   every provider was unavailable.
 */
async function callProviders(providers, system, user, log, taskName) {
  for (const provider of providers) {
    try {
      // temperature 0 for determinism (R-QW-1.6). No tools are passed: the
      // provider contract has no field for them (R-QW-1.9).
      const text = await provider.complete({ system, user, temperature: 0 });
      return { text, provider: provider.name };
    } catch (err) {
      if (!isProviderUnavailable(err)) {
        throw err;
      }
      // Log only the provider name and a short reason, never customer text.
      log('provider-unavailable', { taskName, provider: provider.name, reason: err.reason });
    }
  }
  return null;
}

/**
 * Parse + validate one model response.
 *
 * @returns {{ ok: true, data: unknown } | { ok: false, errors: string[] }}
 *   `errors` holds validator paths/rules only, never raw values.
 */
function checkResponse(text, taskDef, input) {
  const parsed = parseJsonLenient(text);
  if (!parsed.ok) {
    return { ok: false, errors: ['response was not valid JSON'] };
  }
  const result = validateAgainstSchema(taskDef.schema, parsed.value);
  if (!result.valid) {
    return { ok: false, errors: result.errors };
  }

  // Optional per-task check that a JSON schema cannot express (for example
  // "the answer labels must match the labels we sent"). It only runs after the
  // schema passes. A failure is handled like a schema failure: one repair
  // retry, then the fallback. Tasks without `validate` skip this block.
  if (typeof taskDef.validate === 'function') {
    let extra;
    try {
      extra = taskDef.validate(parsed.value, input);
    } catch (err) {
      // A throwing validator must not break the worker. Fixed text only.
      return { ok: false, errors: ['response failed task validation'] };
    }
    if (!extra || extra.valid !== true) {
      // Validators must name labels/paths only, never customer text.
      const errors = extra && Array.isArray(extra.errors) ? extra.errors.filter((e) => typeof e === 'string') : [];
      return { ok: false, errors: errors.length > 0 ? errors : ['response failed task validation'] };
    }
  }
  return { ok: true, data: parsed.value };
}

/** Repair instruction appended to the user message for the single retry. */
function buildRepairInstruction(errors) {
  return [
    '',
    'Your previous response was rejected. Problems found:',
    ...errors.map((e) => `- ${e}`),
    'Respond again with ONLY valid JSON that matches the schema. No prose, no code fences.',
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
/**
 * Run one AI task through the gateway.
 *
 * @param {string} taskName Registered task name, e.g. 'questionWriter'.
 * @param {object} input Task input; passed to prompt.buildUser and fallback.
 * @param {object} [options] Injection points, mainly for tests.
 * @param {Array} [options.providers] Provider list; defaults to real ones.
 * @param {Map} [options.registry] Task registry; defaults to the shared one.
 * @param {Function} [options.log] log(event, fields). Defaults to the
 *   allowlist logger in safeLog.js. Must never receive customer text.
 * @returns {Promise<{ data: unknown, meta: { taskName: string,
 *   templateId: string, templateVersion: number|string,
 *   provider: string|null, fallback: boolean } }>}
 */
export async function runAiTask(taskName, input, options = {}) {
  const registry = options.registry || defaultRegistry;
  const log = options.log || logAiEvent;
  // Started now so every log line can report total latencyMs (R-QW-1.13).
  const elapsedMs = startTimer();

  const taskDef = registry.get(taskName);
  if (!taskDef) {
    // Programmer error, not a model problem: fail loudly.
    throw new Error(`Unknown AI task: ${taskName}`);
  }

  const providers = options.providers || getDefaultProviders();
  const system = buildSystem(taskDef);
  const baseUser = taskDef.prompt.buildUser(input);

  const baseMeta = {
    taskName,
    templateId: taskDef.prompt.id,
    templateVersion: taskDef.prompt.version,
  };

  // Safe default used for every failure path below.
  const fallbackResult = (provider, reason) => {
    log('fallback', {
      taskName,
      templateId: taskDef.prompt.id,
      templateVersion: taskDef.prompt.version,
      provider,
      outcome: 'fallback',
      reason,
      latencyMs: elapsedMs(),
    });
    return {
      data: taskDef.fallback(input),
      meta: { ...baseMeta, provider, fallback: true },
    };
  };

  // Attempt 1.
  const first = await callProviders(providers, system, baseUser, log, taskName);
  if (!first) {
    return fallbackResult(null, 'all-providers-unavailable');
  }
  const firstCheck = checkResponse(first.text, taskDef, input);
  if (firstCheck.ok) {
    log('success', { ...baseMeta, provider: first.provider, outcome: 'success', attempt: 1, latencyMs: elapsedMs() });
    return { data: firstCheck.data, meta: { ...baseMeta, provider: first.provider, fallback: false } };
  }

  // Attempt 2: the one and only retry (R-QW-1.11), with a repair note that
  // lists validator paths. Raw model values are never echoed back.
  log('retrying', { taskName, provider: first.provider });
  const retryUser = baseUser + buildRepairInstruction(firstCheck.errors);
  const second = await callProviders(providers, system, retryUser, log, taskName);
  if (!second) {
    return fallbackResult(first.provider, 'all-providers-unavailable-on-retry');
  }
  const secondCheck = checkResponse(second.text, taskDef, input);
  if (secondCheck.ok) {
    log('success', { ...baseMeta, provider: second.provider, outcome: 'success', attempt: 2, latencyMs: elapsedMs() });
    return { data: secondCheck.data, meta: { ...baseMeta, provider: second.provider, fallback: false } };
  }

  // Still invalid: safe fallback (R-QW-1.12).
  return fallbackResult(second.provider, 'invalid-after-retry');
}
