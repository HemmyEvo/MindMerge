import { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import '../styles/RevealView.css';
import {
  OVERRIDE_OPTIONS,
  aiSaidText,
  impactLabel,
  overrideControls,
  shouldShowResolve,
  summaryItems,
  verdictLabel,
} from '../shared/helpers';
import { answerCoverage } from '../lib/roundScreen';
import { buildReadings } from '../lib/readings';
import { mergeUsers } from '../lib/userNames';
import { getUsers, overrideVerdict, startResolution } from '../api/resolvers';
import Card from '../components/Card';
import InsightBanner from '../components/InsightBanner';
import StateStrip from '../components/StateStrip';
import Readings from '../components/Readings';
import EvidenceBox from '../components/EvidenceBox';
import Button from '../components/Button';
import Banner from '../components/Banner';
import ErrorPanel from '../components/ErrorPanel';
import Field from '../components/Field';

// Verdict -> Chip tone. The chip also carries a symbol, so color is never the
// only signal (R-GP-4.10).
const VERDICT_TONE = { AGREED: 'success', DIFFERENT: 'danger', UNCLEAR: 'warning' };
const verdictTone = (verdict) => VERDICT_TONE[verdict] || 'neutral';

/** Collects every account ID shown on this screen, once each. */
function collectAccountIds(questions) {
  const ids = new Set();
  for (const q of questions) {
    if (q.overriddenBy) ids.add(q.overriddenBy);
    for (const group of q.groups || []) {
      for (const answer of group.answers || []) {
        if (answer && answer.accountId) ids.add(answer.accountId);
      }
    }
  }
  return [...ids].sort();
}

/**
 * Revealed answers, grouped by outcome, with the AI verdict per question
 * (R-GP-10.x). Also used inside the Results tab of ResolveView, so it only
 * needs `state` and `reload`.
 *
 * Privacy: answers are read only from `state.reveal`. The server sends that
 * block once the round is REVEALED or later; nothing is filtered here.
 *
 * @param {object} props
 * @param {object} props.state round state from useRound
 * @param {() => void} props.reload refetches the round state
 * @param {boolean} [props.hideResolutionAction] hide "Start resolution" when embedded
 */
// `readOnly` (Judge Mode): results only, with no override controls and no "Start resolution".
export default function RevealView({ state, reload, hideResolutionAction = false, readOnly = false }) {
  const reveal = state && state.reveal;
  const questions = useMemo(() => (reveal && reveal.questions) || [], [reveal]);
  const roundId = state && state.round ? state.round.id : undefined;

  // Account ID -> display name. Stays empty if getUsers fails; labels then
  // fall back to the role (R-GP-10.4).
  const [names, setNames] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(null); // { questionId, error }
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState(null);

  // Join the IDs into one string so the effect only re-runs when the set changes.
  const idKey = collectAccountIds(questions).join(',');
  useEffect(() => {
    if (!idKey) return undefined;
    let cancelled = false;
    getUsers(idKey.split(',')).then((res) => {
      if (cancelled || !res || !res.ok) return;
      const users = Array.isArray(res.result) ? res.result : res.result && res.result.users;
      setNames((prev) => mergeUsers(prev, users));
    });
    return () => {
      cancelled = true;
    };
  }, [idKey]);

  if (!reveal) {
    return (
      <section className="sy-reveal" aria-labelledby="sy-reveal-title">
        <h2 id="sy-reveal-title">Results</h2>
        <Banner tone="info">Results are not available yet.</Banner>
      </section>
    );
  }

  async function override(questionId, verdict) {
    setBusyId(questionId);
    setError(null);
    const res = await overrideVerdict(roundId, questionId, verdict);
    if (!res.ok) {
      setBusyId(null);
      setError({ questionId, error: res.error });
      return;
    }
    try {
      await reload();
    } catch (e) {
      setError({ questionId, error: e });
    }
    setBusyId(null);
  }

  async function beginResolution() {
    setStarting(true);
    setStartError(null);
    const res = await startResolution(roundId);
    if (!res.ok) {
      setStarting(false);
      setStartError(res.error);
      return;
    }
    try {
      await reload();
    } catch (e) {
      setStartError(e);
    }
    setStarting(false);
  }

  const showStart = !readOnly && !hideResolutionAction && shouldShowResolve(state);
  const players = (state && state.players) || [];
  // The orange insight banner points at the first question the team read differently.
  const firstDifferent = questions.find((q) => q.verdict === 'DIFFERENT');

  return (
    <section className="sy-reveal" aria-labelledby="sy-reveal-title">
      <header className="sy-reveal__header">
        <div>
          <span className="sy-reveal__eyebrow">{`THE REVEAL · ${(state && state.round && state.round.issueKey) || ''}`}</span>
          <h2 id="sy-reveal-title">
            {firstDifferent
              ? `Same story, ${Math.max(2, (firstDifferent.groups && firstDifferent.groups.length) || 2)} different outcomes`
              : 'The Reveal'}
          </h2>
        </div>
        <StateStrip
          label="Verdict summary"
          chips={[
            { text: 'Answers revealed', tone: 'blue' },
            ...summaryItems(reveal.summary).map((item) => ({ text: item.text, tone: verdictTone(item.verdict) })),
          ]}
        />
      </header>

      {firstDifferent ? (
        <InsightBanner title={`Question ${firstDifferent.position} was read differently`}>
          {firstDifferent.reason || 'The team gave answers that do not match. Compare the readings below.'}
        </InsightBanner>
      ) : null}

      <ol className="sy-reveal__list">
        {questions.map((q) => {
          // Read-only: no override controls at all.
          const controls = readOnly
            ? { showActuallySame: false, showPmOverride: false }
            : overrideControls(state, q);
          const aiSaid = aiSaidText(q);
          const coverage = answerCoverage(q, players);
          const busy = busyId === q.questionId;
          const selectId = `sy-reveal-override-${q.questionId}`;
          const readings = buildReadings(q.groups, names);
          // The viewer's own answers (the server marks them with isYou).
          const ownAnswers = [];
          for (const group of q.groups || []) {
            for (const answer of group.answers || []) {
              if (answer && answer.isYou) ownAnswers.push(answer);
            }
          }
          const chips = [{ text: verdictLabel(q.verdict), tone: verdictTone(q.verdict) }];
          const impactText = impactLabel(q);
          if (impactText) {
            const impactTone =
              q.impact === 'CRITICAL' || q.impact === 'HIGH'
                ? 'danger'
                : q.impact === 'LOW'
                  ? 'success'
                  : 'amber';
            chips.push({ text: impactText, tone: impactTone });
          }
          if (coverage.total > 0) {
            chips.push({
              text: `${coverage.answered} of ${coverage.total} players answered`,
              tone: coverage.partial ? 'amber' : 'grey',
            });
          }
          return (
            <li key={q.questionId}>
              <Card className="sy-reveal__card">
                <div className="sy-reveal__qhead">
                  <span className="sy-reveal__num" aria-hidden="true">
                    {q.position}
                  </span>
                  <h3 className="sy-reveal__question">
                    <span className="sy-sr-only">{`Question ${q.position}: `}</span>
                    {q.text}
                  </h3>
                </div>

                <StateStrip label={`Question ${q.position} state`} chips={chips} />
                {aiSaid ? (
                  <p className="sy-reveal__note">
                    {`${aiSaid}, overridden by ${
                      Object.prototype.hasOwnProperty.call(names, q.overriddenBy)
                        ? names[q.overriddenBy]
                        : 'a team member'
                    }`}
                  </p>
                ) : null}
                {q.fallback ? (
                  <Banner tone="warning">
                    The AI judge could not decide, so this question needs a human to review it.
                  </Banner>
                ) : null}

                <Readings readings={readings} />

                {ownAnswers.length > 0 ? (
                  <div className="sy-reveal__own">
                    <h4 className="sy-reveal__own-title">Your answer</h4>
                    {ownAnswers.map((answer, i) => (
                      <p key={`${answer.role}-${i}`} className="sy-reveal__text">
                        {answer.text}
                      </p>
                    ))}
                  </div>
                ) : null}

                {q.reason ? (
                  <EvidenceBox title="Why the AI judge decided this">
                    <p className="sy-reveal__reason">{q.reason}</p>
                    {q.impactReason ? <p className="sy-reveal__reason">{q.impactReason}</p> : null}
                  </EvidenceBox>
                ) : null}

                {controls.showActuallySame || controls.showPmOverride ? (
                  <div className="sy-reveal__controls">
                    {controls.showActuallySame ? (
                      <Button
                        size="sm"
                        loading={busy}
                        disabled={busyId !== null}
                        onClick={() => override(q.questionId, 'AGREED')}
                      >
                        Actually the same
                      </Button>
                    ) : null}
                    {controls.showPmOverride ? (
                      <Field label="Override verdict" id={selectId} className="sy-reveal__override">
                        <select
                          value={q.verdict}
                          disabled={busyId !== null}
                          onChange={(e) => {
                            if (e.target.value && e.target.value !== q.verdict) {
                              override(q.questionId, e.target.value);
                            }
                          }}
                        >
                          {OVERRIDE_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </Field>
                    ) : null}
                  </div>
                ) : null}

                {error && error.questionId === q.questionId ? <ErrorPanel error={error.error} /> : null}
              </Card>
            </li>
          );
        })}
      </ol>

      {startError ? <ErrorPanel error={startError} onRetry={beginResolution} /> : null}

      {showStart ? (
        <footer className="sy-reveal__actions">
          <Button variant="primary" loading={starting} disabled={busyId !== null} onClick={beginResolution}>
            Resolve & Merge <ArrowRight size={16} aria-hidden="true" />
          </Button>
          <p className="sy-reveal__hint">Choose the agreed behavior for each question and draft examples.</p>
        </footer>
      ) : null}
    </section>
  );
}
