import React from 'react';
import { Tab, TabList, TabPanel, Tabs } from '@forge/react';
import RevealView from './RevealView';
import ResolutionView from './ResolutionView';

/**
 * What everybody sees while a round is RESOLVING (task 5.6).
 *
 * Two tabs keep the panel usable in a narrow space:
 *   1. "Resolution": the PM's decisions and the drafted examples (ResolutionView).
 *   2. "Results": the reveal screen (RevealView), so the PM can still compare
 *      answers or override a verdict while resolving (R-CE-3.2).
 *
 * Why Tabs: both views are long. Showing one at a time avoids a very tall page.
 * Tabs are uncontrolled, so a quiet reload (onRefresh) keeps the chosen tab.
 *
 * Props: state (getRoundState result), onRefresh, and optional `approveSlot`
 * passed through to ResolutionView (a node, or a function given `{ examples }`).
 */
const ResolvingScreen = ({ state, onRefresh, approveSlot = null }) => (
  <Tabs id="resolving-tabs">
    <TabList>
      <Tab>Resolution</Tab>
      <Tab>Results</Tab>
    </TabList>
    <TabPanel>
      <ResolutionView state={state} onRefresh={onRefresh} approveSlot={approveSlot} />
    </TabPanel>
    <TabPanel>
      <RevealView state={state} onRefresh={onRefresh} />
    </TabPanel>
  </Tabs>
);

export default ResolvingScreen;
