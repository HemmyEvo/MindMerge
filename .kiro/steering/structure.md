# Project Structure

```
manifest.yml                 Forge app definition: modules, functions, resources, runtime, app id
package.json                 Dependencies and the `lint` script
.eslintrc                    ESLint config
AGENTS.md                    Detailed Forge rules for AI assistants
src/
  index.js                   Re-exports `handler` from ./resolvers (function key `resolver`)
  resolvers/index.js         Resolver definitions (`resolver.define(...)`), exports `handler`
  symmetry-mcp-tools.js      Rovo action handler `messageLogger` (function key `resolver-2`)
  frontend/index.jsx         UI Kit entry point (resource key `main`), renders via ForgeReconciler
```

## Conventions

- Manifest `function` entries map handlers to code: `index.handler` -> `src/index.js`, `symmetry-mcp-tools.messageLogger` -> `src/symmetry-mcp-tools.js`.
- Frontend calls backend with `invoke('<resolverName>', payload)` from `@forge/bridge`; names must match `resolver.define('<name>')`.
- New Rovo actions: add an `action` module (with typed `inputs`), reference it from `rovo:mcp` `tools`, and add a matching `function` entry.
- New UI surfaces: add the module and `resource` in `manifest.yml`; default to a global page module if no better fit.
- If a resolver has no definitions left, delete it and remove it from the manifest.
- Do not create a new Forge app or edit unrelated apps; this repo is the app. Use `forge create` only if explicitly asked for a new app.
