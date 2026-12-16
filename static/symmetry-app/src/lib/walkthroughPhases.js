/**
 * Content of the demo walkthrough (R-GP-15.2 to 15.7).
 *
 * Data and small pure helpers only. Nothing here reads Jira, a round, a
 * sandbox or the network: the walkthrough shows made-up screens.
 *
 * Shape: 6 phases, each with 3 to 5 "beats" (one short narration plus the demo
 * scene to show). The beats are also exported as one flat list, in the shape
 * lib/tourEngine.js understands (`kind: 'card'` with `instructions`), so the
 * same tourReducer and keyToAction drive the walkthrough.
 *
 * Narration is plain and written in the first person, as if a guide talks.
 */

/** Poses the guide avatar can take (components/GuideAvatar.jsx). */
export const AVATAR_STATES = Object.freeze(['idle', 'talking', 'pointing', 'thinking', 'celebrating']);

/**
 * The demo scenes and the parts of each that a beat may highlight.
 * components/demo/ draws one scene per key and marks one `Part` per name.
 */
export const SCENE_PARTS = Object.freeze({
  welcome: Object.freeze(['story', 'gap', 'blind']),
  'story-dropdown': Object.freeze(['dropdown', 'start-button', 'risk']),
  questions: Object.freeze(['question', 'sources']),
  approve: Object.freeze(['time-limit', 'invite']),
  answering: Object.freeze(['form', 'status']),
  reveal: Object.freeze(['answers', 'verdict', 'override']),
  examples: Object.freeze(['choice', 'gwt', 'approve']),
  tests: Object.freeze(['input', 'labels']),
  bug: Object.freeze(['reading', 'report', 'verdict']),
  connections: Object.freeze(['status', 'kiro', 'tools']),
  judge: Object.freeze(['sandbox']),
});

/** Names of the scenes, in a stable order. */
export const SCENE_IDS = Object.freeze(Object.keys(SCENE_PARTS));

// One beat. `text` is what the guide says, and it is also the only
// instruction, which is what validateSteps needs for a card step.
const beat = (id, title, text, scene, highlight, avatar) =>
  Object.freeze({
    id,
    kind: 'card',
    title,
    text,
    instructions: Object.freeze([text]),
    scene,
    highlight,
    avatar,
  });

const phase = (id, title, summary, beats) =>
  Object.freeze({ id, title, summary, beats: Object.freeze(beats) });

export const PHASES = Object.freeze([
  phase('welcome', 'Welcome', 'What MindMerge is and why intent alignments are blind.', [
    beat(
      'welcome-hi',
      'Hi, I am your guide',
      'Hi! I\'ll show you how MindMerge works using made-up screens, so nothing you see here is your real Jira. Our demo story is "PAY-318 Retry failed payment at checkout".',
      'welcome',
      'story',
      'celebrating',
    ),
    beat(
      'welcome-gap',
      'The hidden gap',
      'Teams often think they agree on a ticket. Here, the PM keeps a timed-out payment pending, while the developer marks it failed and charges again on retry. A £180 duplicate charge can start right here.',
      'welcome',
      'gap',
      'pointing',
    ),
    beat(
      'welcome-blind',
      'Why intent alignments are blind',
      'So I run a private intent alignment. Everyone answers a few short questions in private, so nobody copies the loudest voice. Then I reveal all the answers side by side and we fix the differences before coding.',
      'welcome',
      'blind',
      'idle',
    ),
  ]),

  phase('start', 'Start intent alignment', 'Pick a story, review the questions, invite players.', [
    beat(
      'start-pick',
      'Pick a story',
      'Click Start alignment on any risky story in Intent Alignments to auto-select it, or pick one in the Story dropdown and I will search Jira. You can also click Skip to choose a skip reason in the modal.',
      'story-dropdown',
      'dropdown',
      'pointing',
    ),
    beat(
      'start-press',
      'Press Start intent alignment',
      'When you press Start intent alignment, I run a risk check across 8 explainable rules, looking for vague wording, missing acceptance criteria, linked Confluence pages, and past bugs like BUG-512.',
      'story-dropdown',
      'start-button',
      'thinking',
    ),
    beat(
      'start-questions',
      'I write the questions',
      'Next I write 3 to 5 short "what happens if..." questions about the story. Each question shows where it came from, so you can check my work.',
      'questions',
      'question',
      'thinking',
    ),
    beat(
      'start-approve',
      'You approve with a time limit',
      'You review the questions, edit them if needed, and approve. Set a time limit from 5 minutes to 30 days, and configure default alignment close rules and team roles in Settings.',
      'approve',
      'time-limit',
      'pointing',
    ),
    beat(
      'start-invite',
      'Invite your players',
      'Invite players as PM, DEV, QA or AI. Human roles (PM, DEV, QA) auto-fill from Settings, while AI agents join via MCP. Invited players get a Jira email link straight to the intent alignment.',
      'approve',
      'invite',
      'idle',
    ),
  ]),

  phase('answer', 'Answer and reveal', 'Private answers, then a side-by-side reveal.', [
    beat(
      'answer-private',
      'Answers stay private',
      'Each player answers privately by choosing option A, B, C, or D (or writing their own answer). All answers stay hidden until everyone finishes or the timer ends.',
      'answering',
      'status',
      'idle',
    ),
    beat(
      'answer-reveal',
      'The reveal',
      'When the intent alignment closes, I group the answers by what they mean and mark each question AGREED, DIFFERENT or UNCLEAR, with a one-line reason. I never see names. Answers are just labelled A to E.',
      'reveal',
      'verdict',
      'thinking',
    ),
    beat(
      'answer-override',
      'You stay in charge',
      'My verdict is a suggestion. Every verdict shows its evidence, and humans can override any of them. You know your team better than I do.',
      'reveal',
      'override',
      'pointing',
    ),
  ]),

  phase('approve', 'Approve examples', 'Turn the agreement into saved examples.', [
    beat(
      'approve-choose',
      'Choose the agreed behavior',
      'For each difference, the PM picks the behavior the team agreed on. In our PAY-318 demo, the team keeps timed-out payments UNRESOLVED, shows Pending, and blocks duplicate charges.',
      'examples',
      'choice',
      'pointing',
    ),
    beat(
      'approve-gwt',
      'I draft Given / When / Then',
      'I turn that choice into a clear example in Given / When / Then form. You can edit the wording before you approve.',
      'examples',
      'gwt',
      'thinking',
    ),
    beat(
      'approve-save',
      'Saved only after you approve',
      'Nothing is written to Jira until the PM approves. Then the examples are saved on the Jira issue as a structured issue property, so AI agents read clean data, and the story shows a read-only summary.',
      'examples',
      'approve',
      'celebrating',
    ),
  ]),

  phase('checks', 'Test Check and Bug Check', 'Hold tests and bugs to what you agreed.', [
    beat(
      'checks-tests',
      'Test Check',
      'After the build, QA or an AI agent reports the tests. I match each one against the agreed examples and label it COVERED, MISSING, CONTRADICTS or UNMATCHED. You can override any label.',
      'tests',
      'labels',
      'pointing',
    ),
    beat(
      'checks-bug-reading',
      'Bug Check: the developer reads first',
      'When a bug arrives, the developer writes privately what they think is broken, before starting any work. That keeps the first reading honest.',
      'bug',
      'reading',
      'idle',
    ),
    beat(
      'checks-bug-result',
      'Bug Check: I compare',
      'Then I compare the developer\'s reading with the QA report and the agreed examples, and say SAME, DIFFERENT or UNCLEAR. A difference shows up before any work is wasted.',
      'bug',
      'verdict',
      'thinking',
    ),
  ]),

  phase('connect', 'Connect AI and MindMerge Challenge', 'Bring in an AI agent, or just try it out.', [
    beat(
      'connect-page',
      'Connect AI agents',
      'Open Connections for separate Rovo agent and MCP tools pages. You can connect multiple AI agents—like Kiro, Claude, Codex, and VS Code Copilot—and track every connected agent.',
      'connections',
      'kiro',
      'pointing',
    ),
    beat(
      'connect-tools',
      'Five tools for agents',
      'Once connected, an agent gets five tools: get_open_questions, submit_answer, get_agreed_examples, report_tests and get_test_check. It follows the same privacy rules as every person.',
      'connections',
      'tools',
      'idle',
    ),
    beat(
      'connect-judge',
      'Try it with MindMerge Challenge',
      'Want to try a full intent alignment right now? MindMerge Challenge is a sandbox with a sample story and simulated teammates. It never touches your real Jira issues. That\'s everything. Have fun!',
      'judge',
      'sandbox',
      'celebrating',
    ),
  ]),
]);

/** All beats in one flat list, in order. This is the step list for tourReducer. */
export const BEATS = Object.freeze(PHASES.flatMap((p) => p.beats.map((b) => Object.freeze({ ...b, phaseId: p.id }))));

/** Index (in BEATS) of the first beat of each phase. */
const PHASE_STARTS = (() => {
  const starts = [];
  let next = 0;
  PHASES.forEach((p) => {
    starts.push(next);
    next += p.beats.length;
  });
  return Object.freeze(starts);
})();

/**
 * Where a flat beat index sits: phase and step numbers (1-based) and the label.
 * An index outside the list is limited to the nearest valid beat.
 */
export function positionOf(index) {
  const n = Math.trunc(Number(index));
  const safe = Number.isFinite(n) ? Math.min(BEATS.length - 1, Math.max(0, n)) : 0;
  let phaseIndex = 0;
  PHASE_STARTS.forEach((start, i) => {
    if (safe >= start) phaseIndex = i;
  });
  const current = PHASES[phaseIndex];
  const step = safe - PHASE_STARTS[phaseIndex] + 1;
  return {
    phaseIndex,
    phase: phaseIndex + 1,
    phaseCount: PHASES.length,
    phaseTitle: current.title,
    step,
    stepCount: current.beats.length,
    label: `Phase ${phaseIndex + 1} of ${PHASES.length} \u00b7 Step ${step} of ${current.beats.length}`,
  };
}

/** Flat index of the first beat of a phase (0-based phase). Invalid input gives 0. */
export function firstBeatOfPhase(phaseIndex) {
  const i = Math.trunc(Number(phaseIndex));
  return Number.isFinite(i) && i >= 0 && i < PHASE_STARTS.length ? PHASE_STARTS[i] : 0;
}

/** Flat index of the first beat of the phase after the one holding `index`, or null on the last phase. */
export function firstBeatOfNextPhase(index) {
  const { phaseIndex } = positionOf(index);
  return phaseIndex + 1 < PHASES.length ? PHASE_STARTS[phaseIndex + 1] : null;
}
