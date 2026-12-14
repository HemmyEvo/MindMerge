import React, { useEffect, useState } from 'react';
import { getSettings } from './api/resolvers';
import { useRoute } from './hooks/useRoute';
import { ROUTES } from './lib/router';
import AppShell from './components/AppShell';
import Spinner from './components/Spinner';
import RouteEffects from './components/RouteEffects';
import HomeView from './views/HomeView';
import RoundsView from './views/RoundsView';
import StartRoundView from './views/StartRoundView';
import RoundDetailView from './views/RoundDetailView';
import TestCheckView from './views/TestCheckView';
import BugCheckView from './views/BugCheckView';
import JudgeView from './views/JudgeView';
import SettingsView from './views/SettingsView';
import ConnectionsView from './views/ConnectionsView';
import HelpView from './views/HelpView';

const NOT_FOUND_NOTICE = 'That page does not exist.';

// Picks the screen for the current route. An unknown route shows Home with a
// notice instead of an error page (R-GP-4.4).
function renderScreen(route, navigate, setRoundMode, theme, onThemeChange) {
  switch (route.name) {
    case ROUTES.rounds:
      return <RoundsView navigate={navigate} />;
    case ROUTES.start:
      return <StartRoundView initialKey={route.params.issue} navigate={navigate} embedded={false} />;
    case ROUTES.round:
      return <RoundDetailView issueKey={route.params.issueKey} navigate={navigate} onRoundMode={setRoundMode} />;
    case ROUTES.testCheck:
      return <TestCheckView navigate={navigate} initialKey={route.params.issue} />;
    case ROUTES.bugCheck:
      return <BugCheckView initialKey={route.params.issue} />;
    case ROUTES.judge:
      return <JudgeView onRoundMode={setRoundMode} />;
    case ROUTES.settings:
      return <SettingsView theme={theme} onThemeChange={onThemeChange} />;
    case ROUTES.connections:
      return <ConnectionsView section={route.params.section} />;
    case ROUTES.help:
      return <HelpView navigate={navigate} />;
    case ROUTES.unknown:
      return <HomeView navigate={navigate} notice={NOT_FOUND_NOTICE} />;
    case ROUTES.home:
    default:
      return <HomeView navigate={navigate} />;
  }
}

export default function App() {
  const { ready, route, navigate } = useRoute();
  // Mode of the open round, reported by the round screen, for the shell's "Sandbox" tag.
  const [roundMode, setRoundMode] = useState(null);
  const [theme, setTheme] = useState('light');

  useEffect(() => {
    let active = true;
    getSettings().then((res) => {
      if (!active || !res || !res.ok || !res.result || !res.result.settings) return;
      const savedTheme = res.result.settings.theme;
      if (savedTheme === 'dark' || savedTheme === 'light') {
        setTheme(savedTheme);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-color-mode', theme);
  }, [theme]);

  // Do not render screens until the first path is known, so a deep link such as
  // /settings never flashes Home first (R-GP-4.2).
  if (!ready) {
    return (
      <main id="content" className="sy-main">
        <Spinner label="Loading MindMerge" />
      </main>
    );
  }

  return (
    <AppShell route={route} navigate={navigate} roundMode={roundMode}>
      {/* Inside AppShell, so it sits inside the announcer provider. */}
      <RouteEffects route={route} />
      {renderScreen(route, navigate, setRoundMode, theme, setTheme)}
    </AppShell>
  );
}
