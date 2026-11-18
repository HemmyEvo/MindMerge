// Rovo agent action handlers for Symmetry (mcp-tools spec, task 6).
//
// Why one exported handler per action: Forge passes an action handler only
// `(payload, context)` and does not say which action was called, so each action
// has its own `function` entry in manifest.yml pointing at its own export.
//
// The logic lives in src/rovo/ so this file stays a thin list of exports, like
// src/symmetry-mcp-tools.js. This file must not import dev or resolver modules.
export { startRoundHandler } from './rovo/startRound';
export { getRoundResultHandler } from './rovo/getRoundResult';
