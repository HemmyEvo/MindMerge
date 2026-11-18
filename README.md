# Forge Hello World

This project contains a Forge app written in Javascript that displays `Hello World!` in a Jira issue panel. 

See [developer.atlassian.com/platform/forge/](https://developer.atlassian.com/platform/forge) for documentation and tutorials explaining Forge.

## Requirements

See [Set up Forge](https://developer.atlassian.com/platform/forge/set-up-forge/) for instructions to get set up.

## Quick start

- Modify your app frontend by editing the `src/frontend/index.jsx` file.

- Modify your app backend by editing the `src/resolvers/index.js` file to define resolver functions. See [Forge resolvers](https://developer.atlassian.com/platform/forge/runtime-reference/custom-ui-resolver/) for documentation on resolver functions.

- Build and deploy your app by running:
```
forge deploy
```

- Install your app in an Atlassian site by running:
```
forge install
```

- Develop your app by running `forge tunnel` to proxy invocations locally:
```
forge tunnel
```

### Notes
- Use the `forge deploy` command when you want to persist code changes.
- Use the `forge install` command when you want to install the app on a new site.
- Once the app is installed on a site, the site picks up the new app changes you deploy without needing to rerun the install command.

## Support

See [Get help](https://developer.atlassian.com/platform/forge/get-help/) for how to get help and provide feedback.

## Global page UI

Symmetry has a full-screen global page in Jira. It is a Custom UI app (Vite and React) that calls the same backend resolvers as the issue panel. The source is in `static/symmetry-app/`. Forge serves the built output from `static/symmetry-app/build`.

### Setup

Install the UI dependencies once, and again whenever `static/symmetry-app/package.json` changes:
```
npm run install:ui
```

This also installs the Bricolage Grotesque font (`@fontsource-variable/bricolage-grotesque`), which is now listed in the UI `package.json`. If the font is ever missing, install it by hand:
```
npm --prefix static/symmetry-app install @fontsource-variable/bricolage-grotesque
```

### Commands

- `npm run install:ui` installs the UI dependencies.
- `npm run build:ui` builds the UI once into `static/symmetry-app/build`.
- `npm run dev:ui` rebuilds the UI each time a source file changes (`vite build --watch`).

### Build before lint and deploy

Run `npm run build:ui` before `forge lint` and `forge deploy`. The manifest resource points at the `build` folder, so a missing build makes both commands fail.
```
npm run build:ui
forge lint
forge deploy
```

### Tunnel (two terminals)

Use two terminals so UI changes are rebuilt while the tunnel runs:

- Terminal 1: `npm run dev:ui`
- Terminal 2: `forge tunnel`

Restart the tunnel after you change `manifest.yml`.

### Testing

See [GLOBAL-PAGE-UI-TESTING.md](GLOBAL-PAGE-UI-TESTING.md) for the manual test steps.
