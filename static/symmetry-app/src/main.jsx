// Owner decision 9: bundled fonts Inter and JetBrains Mono (SIL OFL 1.1). Vite
// emits the .woff2 files into the build folder, so they load from the same
// origin as the page (no CSP change needed). Loaded first so the @font-face
// rules exist before other CSS.
import '@fontsource-variable/inter/wght.css';
import '@fontsource-variable/jetbrains-mono/wght.css';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { view } from '@forge/bridge';
import './styles/tailwind.css';
// tokens.css defines the --sy-* aliases used by base.css and Tailwind utilities.
import './styles/tokens.css';
import './styles/base.css';
import App from './App.jsx';

async function start() {
  // Custom UI runs inside an iframe. Enabling the theme makes Jira's design
  // tokens (--ds-*) available so the page follows light/dark mode. We wait for
  // it so the first paint already has the right colors.
  // If it fails we still render, using the CSS fallback colors.
  try {
    await view.theme.enable();
  } catch (error) {
    console.warn('Could not enable the Jira theme; using fallback colors.');
  }

  createRoot(document.getElementById('root')).render(<App />);
}

start();
