import { SCENE_IDS } from '../../lib/walkthroughPhases';
import { ApproveScene, QuestionsScene, StoryDropdownScene, WelcomeScene } from './StartScenes';
import { AnsweringScene, ExamplesScene, RevealScene } from './RoundScenes';
import { BugScene, ConnectionsScene, JudgeScene, TestsScene } from './CheckScenes';

/**
 * The scene for each name used by a beat in lib/walkthroughPhases.js.
 * A test checks that this table and SCENE_IDS list the same names.
 */
export const SCENES = Object.freeze({
  welcome: WelcomeScene,
  'story-dropdown': StoryDropdownScene,
  questions: QuestionsScene,
  approve: ApproveScene,
  answering: AnsweringScene,
  reveal: RevealScene,
  examples: ExamplesScene,
  tests: TestsScene,
  bug: BugScene,
  connections: ConnectionsScene,
  judge: JudgeScene,
});

/**
 * One demo screen (R-GP-15.7, 15.8).
 *
 * Props:
 *  - scene: a name from SCENE_IDS
 *  - highlight: the name of one part of that scene to ring, or undefined
 *
 * The frame is always labelled "Demo data, not your Jira". The scene reads
 * nothing from the app: it is fixed, made-up markup.
 */
export default function DemoScene({ scene, highlight }) {
  const Scene = SCENE_IDS.includes(scene) ? SCENES[scene] : null;
  return (
    <figure className="sy-demo" aria-label="Demo screen">
      <figcaption className="sy-demo__badge">Demo data, not your Jira</figcaption>
      <div className="sy-demo__screen" data-scene={scene}>
        {Scene ? <Scene highlight={highlight} /> : null}
      </div>
    </figure>
  );
}
