import React from 'react';
import { useRoute } from './hooks/useRoute';
import { ROUTES } from './lib/router';
import AppShell from './components/AppShell';
import Spinner from './components/Spinner';
import HomeView from './views/HomeView';
import StartRoundView from './views/StartRoundView';
import RoundDetailView from './views/RoundDetailView';
import TestCheckView from './views/TestCheckView';
import BugCheckView from './views/BugCheckView';
import JudgeView from './views/JudgeView';
import SettingsView from './views/SettingsView';

const NOT_FOUND_NOTICE = 'That page does not exist.';

// Picks the screen for the current route. An unknown route shows Home with a
// notice instead of an error page (R-GP-4.4).
function renderScreen(route, navigate) {
  switch (route.name) {
    case ROUTES.start:
      return <StartRoundView initialKey={route.params.issue} navigate={navigate} embedded={false} />;
    case ROUTES.round:
      return <RoundDetailView issueKey={route.params.issueKey} navigate={navigate} />;
    case ROUTES.testCheck:
      return <TestCheckView />;
    case ROUTES.bugCheck:
      return <BugCheckView />;
    case ROUTES.judge:
      return <JudgeView />;
    case ROUTES.settings:
      return <SettingsView />;
    case ROUTES.unknown:
      return <HomeView navigate={navigate} notice={NOT_FOUND_NOTICE} />;
    case ROUTES.home:
    default:
      return <HomeView navigate={navigate} />;
  }
}

export default function App() {
  const { ready, route, navigate } = useRoute();

  // Do not render screens until the first path is known, so a deep link such as
  // /settings never flashes Home first (R-GP-4.2).
  if (!ready) {
    return (
      <main id="content" className="sy-main">
        <Spinner label="Loading Symmetry" />
      </main>
    );
  }

  return (
    <AppShell route={route} navigate={navigate}>
      {renderScreen(route, navigate)}
    </AppShell>
  );
}
