import { useCallback, useEffect, useRef, useState } from 'react';
import '../styles/JudgeView.css';
import { MAX_ANSWER_LENGTH, sortQuestions } from '../shared/helpers';
import {
  getJudgeRoundState,
  resetJudgeRound,
  startJudgeRound,
  submitJudgeAnswers,
} from '../api/resolvers';
import { usePolling } from '../hooks/usePolling';
import { POLL_FAST_MS } from '../lib/pollPolicy';
import Banner from '../components/Banner';
import Button from '../components/Button';
import Card from '../components/Card';
import ChoiceCard from '../components/ChoiceCard';
import ConfirmDialog from '../components/ConfirmDialog';
import ErrorPanel from '../components/ErrorPanel';
import PageHead from '../components/PageHead';
import Spinner from '../components/Spinner';
import RevealView from './RevealView';

// Radio value that means "I will type my own answer" instead of a quick pick.
const OWN_ANSWER = '__own__';

// Round statuses from which the server includes the reveal block.
const REVEALED_STATUSES = new Set(['REVEALED', 'RESOLVING', 'DONE']);

/**
 * Builds the `answers` payload for `submitJudgeAnswers`: one entry per question,
 * either a quick pick (`pickKey`) or free text (`text`), never both.
 * Returns null while any question is unanswered or a typed answer is too long.
 * Only `questionId`, `pickKey` and `text` are sent: no issue key and no mode.
 */
function buildAnswers(questions, choices, texts) {
  const answers = [];
  for (const q of questions) {
    const choice = choices[q.id];
    if (!choice) return null;
    if (choice === OWN_ANSWER) {
      const text = (texts[q.id] || '').trim();
      if (!text || text.length > MAX_ANSWER_LENGTH) return null;
      answers.push({ questionId: q.id, text });
    } else {
      answers.push({ questionId: q.id, pickKey: choice });
    }
  }
  return answers;
}

/**
 * Judge Mode: a sandbox round with scripted questions and simulated teammates.
 *
 * Everything goes through the four Judge resolvers. No issue key and no `mode`
 * is ever sent, nothing is written to Jira, and `approveExamples` is never
 * called (R-GP-4.5, 4.7).
 *
 * Privacy: before REVEALED the server sends no teammate answers, so there is
 * nothing to hide here. The answer form shows only the viewer's own input
 * (R-GP-4.6).
 *
 * @param {object} props
 * @param {(mode: string|null) => void} [props.onRoundMode] tells the app shell
 *   the round's mode so the top bar shows the "Sandbox" tag (R-GP-4.4)
 */
export default function JudgeView({ onRoundMode }) {
  const [loading, setLoading] = useState(true);
  const [state, setState] = useState(null); // last getJudgeRoundState result
  const [error, setError] = useState(null); // { source, error, retry }
  const [busy, setBusy] = useState(null); // 'start' | 'submit' | 'reset' | null
  const [choices, setChoices] = useState({}); // questionId -> pickKey or OWN_ANSWER
  const [texts, setTexts] = useState({}); // questionId -> typed answer
  const [step, setStep] = useState(0); // current question index (0..4)
  const [confirmReset, setConfirmReset] = useState(false);

  // Ignore results that arrive after the screen is gone.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** Loads the viewer's sandbox round. `quiet` skips the spinner (polling). */
  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    const res = await getJudgeRoundState();
    if (!mounted.current) return;
    if (res.ok) {
      setState(res.result);
      setError((prev) => (prev && prev.source === 'load' ? null : prev));
    } else if (!quiet) {
      setError({ source: 'load', error: res.error, retry: () => load(false) });
    }
    if (!quiet) setLoading(false);
  }, []);

  useEffect(() => {
    load(false);
  }, [load]);

  const round = state && state.round ? state.round : null;
  const status = round ? round.status : null;

  // Show the "Sandbox" tag while a sandbox round is on screen.
  const hasRound = Boolean(round);
  useEffect(() => {
    if (typeof onRoundMode !== 'function') return undefined;
    onRoundMode(hasRound ? 'JUDGE' : null);
    return () => onRoundMode(null);
  }, [hasRound, onRoundMode]);

  // The comparison runs in the background after the last answer. Poll quietly
  // until the round is revealed.
  usePolling(() => load(true), status === 'CLOSED' ? POLL_FAST_MS : null);

  /** Runs one action, shows its error with a Retry, and reloads on success. */
  async function act(kind, call, afterOk) {
    setBusy(kind);
    setError(null);
    const res = await call();
    if (!mounted.current) return;
    if (!res.ok) {
      setBusy(null);
      setError({ source: kind, error: res.error, retry: () => act(kind, call, afterOk) });
      return;
    }
    if (afterOk) afterOk();
    await load(true);
    if (mounted.current) setBusy(null);
  }

  const start = () => act('start', () => startJudgeRound());

  const questions = sortQuestions(state && state.questions);
  const picks = (state && state.judgePicks) || {};
  const answers = buildAnswers(questions, choices, texts);

  // Choices and typed text stay in state when a submit fails, so Retry loses nothing.
  const submit = () => {
    if (!answers) return Promise.resolve();
    return act('submit', () => submitJudgeAnswers(round.id, answers));
  };

  const reset = async () => {
    setConfirmReset(false);
    await act('reset', () => resetJudgeRound(), () => {
      setChoices({});
      setTexts({});
      setStep(0);
    });
  };

  function renderBody() {
    if (loading && !state) return <Spinner label="Loading MindMerge Challenge" />;
    if (!state) return null;

    // No sandbox round yet: offer to start one.
    if (!round) {
      return (
        <Card as="section" className="sy-judge__card" aria-labelledby="sy-judge-start">
          <h2 id="sy-judge-start">Start a sandbox alignment</h2>
          <p>
            A sample story, different from the main demo. Answer privately, then see how the team’s readings
            compare. Nothing is saved to Jira.
          </p>
          <div>
            <Button variant="primary" loading={busy === 'start'} disabled={busy !== null} onClick={start}>
              Start MindMerge Challenge
            </Button>
          </div>
        </Card>
      );
    }

    if (status === 'OPEN') {
      const canSubmit = Boolean(answers) && busy === null;
      const safeStep = questions.length > 0 ? Math.min(step, questions.length - 1) : 0;
      const currentQ = questions[safeStep] || null;
      const currentChoice = currentQ ? choices[currentQ.id] : null;
      const currentText = currentQ ? texts[currentQ.id] || '' : '';
      const currentAnswered = Boolean(
        currentChoice &&
          (currentChoice !== OWN_ANSWER ||
            (currentText.trim().length > 0 && currentText.trim().length <= MAX_ANSWER_LENGTH)),
      );
      const progressPct = questions.length > 0 ? Math.round(((safeStep + 1) / questions.length) * 100) : 0;

      return (
        <section className="sy-judge__form" aria-labelledby="sy-judge-answers">
          <Card className="sy-judge__card">
            <div className="sy-judge__story-head">
              <strong>SUB-77 · Customers can cancel their subscription anytime</strong>
              <span className="sy-judge__eyebrow">Risk score: 8 · Sample story only</span>
            </div>
            <p>
              As a subscriber, I want to cancel my subscription at any time so that I control my membership and future
              payments.
            </p>
            <p className="sy-judge__eyebrow">
              Acceptance criteria: The subscriber can cancel from Account settings · A confirmation message is shown ·
              No further payments are taken after cancelling.
            </p>
          </Card>

          <div className="sy-judge__progress">
            <div className="sy-judge__progress-head">
              <h2 id="sy-judge-answers">{`Question ${safeStep + 1} of ${questions.length || 5}`}</h2>
              <span className="sy-judge__eyebrow">Answers stay private until the reveal</span>
            </div>
            <progress className="sy-judge__bar" value={progressPct} max={100} aria-label="Challenge progress" />
          </div>

          {currentQ ? (
            <Card className="sy-judge__card">
              <fieldset className="sy-judge__options" disabled={busy !== null}>
                <legend className="sy-judge__question">{currentQ.text}</legend>
                {currentQ.why_asked ? (
                  <p className="sy-judge__eyebrow">{`Why we ask: ${currentQ.why_asked}`}</p>
                ) : null}
                {(picks[currentQ.id] || []).map((pick) => (
                  <ChoiceCard
                    key={pick.pickKey}
                    name={`judge-q-${currentQ.id}`}
                    value={pick.pickKey}
                    label={pick.label}
                    checked={currentChoice === pick.pickKey}
                    onChange={() => setChoices({ ...choices, [currentQ.id]: pick.pickKey })}
                  />
                ))}
                <ChoiceCard
                  name={`judge-q-${currentQ.id}`}
                  value={OWN_ANSWER}
                  label="Write my own answer"
                  checked={currentChoice === OWN_ANSWER}
                  onChange={() => setChoices({ ...choices, [currentQ.id]: OWN_ANSWER })}
                />
              </fieldset>
              {currentChoice === OWN_ANSWER ? (
                <label className="sy-judge__own">
                  <span className="sy-sr-only">{`Your own answer to question ${safeStep + 1}`}</span>
                  <textarea
                    rows={3}
                    value={currentText}
                    maxLength={MAX_ANSWER_LENGTH}
                    disabled={busy !== null}
                    placeholder="Type your expected behaviour..."
                    onChange={(e) => setTexts({ ...texts, [currentQ.id]: e.target.value })}
                  />
                </label>
              ) : null}
            </Card>
          ) : null}

          <div className="sy-judge__actions">
            <Button
              variant="secondary"
              disabled={safeStep === 0 || busy !== null}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
            >
              Back
            </Button>
            {safeStep < questions.length - 1 ? (
              <Button
                variant="primary"
                disabled={!currentAnswered || busy !== null}
                onClick={() => setStep((s) => Math.min(questions.length - 1, s + 1))}
              >
                Next
              </Button>
            ) : (
              <Button variant="primary" loading={busy === 'submit'} disabled={!canSubmit} onClick={submit}>
                Reveal the team’s readings
              </Button>
            )}
          </div>
          {!currentAnswered ? <p className="sy-judge__helper">Pick an answer or write your own to continue.</p> : null}
        </section>
      );
    }

    if (REVEALED_STATUSES.has(status)) {
      const comps = Array.isArray(state && state.comparisons) ? state.comparisons : [];
      const agreedCount = comps.filter((c) => c && c.verdict === 'AGREED').length;
      const gapCount = Math.max(0, questions.length - agreedCount);
      return (
        <div className="sy-judge__form">
          <Banner tone="warning" title={`The team agreed on only ${agreedCount} of ${questions.length || 5} questions.`}>
            {`${gapCount} hidden gaps found · 0 lines of code written. See how Sarah (PM), James (developer), Olivia (QA), and the AI coding agent answered below.`}
          </Banner>
          {/* Read-only: no override and no "Start resolution", so nothing can be saved. */}
          <RevealView state={state} reload={() => load(true)} readOnly />
        </div>
      );
    }

    // CLOSED (or any other status before the reveal): comparing, answers hidden.
    return (
      <Card as="section" className="sy-judge__card" aria-labelledby="sy-judge-comparing">
        <h2 id="sy-judge-comparing">Comparing answers</h2>
        <Spinner label="Comparing answers. This page updates by itself." />
        <div>
          <Button variant="secondary" onClick={() => load(false)}>
            Refresh
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <div className="sy-judge">
      <PageHead
        eyebrow="Try it yourself"
        title="Think everyone reads requirements the same way?"
        subtitle="A sample story, different from the main demo. Your answer stays private until the reveal."
      >
        {round ? (
          <Button variant="secondary" disabled={busy !== null} onClick={() => setConfirmReset(true)}>
            Reset alignment
          </Button>
        ) : null}
      </PageHead>

      {round ? (
        <Banner tone="info">This is a sandbox alignment. Nothing here is read from or written to Jira.</Banner>
      ) : null}

      {/* Any Judge resolver error, with a retry that repeats the failed call. */}
      {error ? <ErrorPanel error={error.error} onRetry={error.retry} /> : null}

      {renderBody()}

      <Card as="section" className="sy-judge__card" aria-labelledby="sy-judge-mcp-trace">
        <h2 id="sy-judge-mcp-trace">Recorded MCP &amp; Test Check preview</h2>
        <p>
          Sample offline trace showing how a coding agent (Kiro / Rovo MCP) reads agreed examples and verifies tests without touching any live Jira issue:
        </p>
        <pre className="sy-judge__trace">
{[
  '1. MCP get_agreed_examples({ issueKey: "SUB-77" })',
  '   -> { version: 1, examples: [{ given: "a cancelled subscription is still inside its paid period", when: "the customer reactivates", then: "the same subscription continues with no extra charge" }] }',
  '',
  '2. MCP report_tests({ issueKey: "SUB-77", example_version: 1, tests: [...] })',
  '   -> { testCheckId: "tc-sample", status: "PENDING" }',
  '',
  '3. MCP get_test_check({ issueKey: "SUB-77" })',
  '   -> Agreement: Approved v1 · Reported tests: Contradictions · Code: Not inspected',
  '   -> Catch: "test_new_subscription_on_reactivate" labeled CONTRADICTS (expects creating a second subscription).',
].join('\n')}
        </pre>
      </Card>

      <ConfirmDialog
        open={confirmReset}
        title="Reset the sandbox alignment?"
        confirmLabel="Reset alignment"
        tone="danger"
        onConfirm={reset}
        onCancel={() => setConfirmReset(false)}
      >
        <p>Your answers and the results are thrown away and a fresh alignment starts. Nothing in Jira changes.</p>
      </ConfirmDialog>
    </div>
  );
}
