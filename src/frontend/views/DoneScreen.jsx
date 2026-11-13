import React from 'react';
import { Tab, TabList, TabPanel, Tabs } from '@forge/react';
import AgreedExamplesView from './AgreedExamplesView';
import RevealView from './RevealView';

/**
 * What everybody sees once a round is DONE (task 7.2, R-CE-6.1).
 *
 * Two tabs, like ResolvingScreen: the agreed examples first, and "Results"
 * (the reveal view, read-only once DONE) so the discussion stays reachable.
 */
const DoneScreen = ({ state, onRefresh, issueKey }) => (
  <Tabs id="done-tabs">
    <TabList>
      <Tab>Agreed examples</Tab>
      <Tab>Results</Tab>
    </TabList>
    <TabPanel>
      <AgreedExamplesView state={state} issueKey={issueKey} />
    </TabPanel>
    <TabPanel>
      <RevealView state={state} onRefresh={onRefresh} />
    </TabPanel>
  </Tabs>
);

export default DoneScreen;
