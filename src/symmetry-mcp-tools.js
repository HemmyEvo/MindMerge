// MCP tool handlers for Symmetry (mcp-tools spec).
//
// Why one exported handler per tool: Forge passes an action handler only
// `(payload, context)`. `payload` holds the declared inputs and `context` holds
// the caller identity. Neither tells the handler WHICH action was invoked, so a
// single shared function cannot dispatch by action key. Instead, manifest.yml has
// one `function` entry per action, each pointing at its own export below.
//
// This file must not import dev or resolver modules (static tests check that).
// Task 2.2 only adds stubs; later tasks replace the stubs with real logic.

// Structured error shape required by R-MCP-2.8: { error: { code, message } }.
// No stack traces, no internals.
function notImplemented(toolName) {
  return {
    error: {
      code: 'NOT_IMPLEMENTED',
      message: `Tool ${toolName} is not implemented yet.`,
    },
  };
}

// Builds a stub handler for one tool. Replaced by withToolGuard(...) later.
function createStubHandler(toolName) {
  return async function stubHandler() {
    return notImplemented(toolName);
  };
}

// Real tool (task 4.1). The logic lives in src/mcp/ so this file stays a list of exports.
export { getOpenQuestionsHandler } from './mcp/getOpenQuestions';
// Real tool (task 4.3).
export { submitAnswerHandler } from './mcp/submitAnswer';
// Real tool (task 4.4).
export { getAgreedExamplesHandler } from './mcp/getAgreedExamples';
// Real tools (test-and-bug-check task 2.4).
export { reportTestsHandler } from './mcp/reportTests';
export { getTestCheckHandler } from './mcp/getTestCheck';

// Generic fallback handler (not referenced by the manifest). Always reports
// NOT_IMPLEMENTED because it cannot know which tool was called.
export const handler = createStubHandler('unknown');
