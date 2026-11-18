import { useEffect, useMemo, useState } from 'react';
import '../styles/RevealView.css';
import {
  OVERRIDE_OPTIONS,
  aiSaidText,
  answerAuthor,
  groupTitle,
  overrideControls,
  shouldShowResolve,
  summaryItems,
  verdictLabel,
} from '../shared/helpers';
import { answerCoverage } from '../lib/roundScreen';
import { labelFor, mergeUsers } from '../lib/userNames';
import { getUsers, overrideVerdict, startResolution } from '../api/resolvers';
import Card from '../components/Card';
import Chip from '../components/Chip';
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
export default function RevealView({ state, reload, hideResolutionAction = false }) {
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

  const showStart = !hideResolutionAction && shouldShowResolve(state);
  const players = (state && state.players) || [];

  return (
    <section className="sy-reveal" aria-labelledby="sy-reveal-title">
      <header className="sy-reveal__header">
        <h2 id="sy-reveal-title">Results</h2>
        <ul className="sy-reveal__summary" aria-label="Verdict summary">
          {summaryItems(reveal.summary).map((item) => (
            <li key={item.verdict}>
              <Chip tone={verdictTone(item.verdict)}>{item.text}</Chip>
            </li>
          ))}
        </ul>
      </header>

      <ol className="sy-reveal__list">
        {questions.map((q) => {
          const controls = overrideControls(state, q);
          const aiSaid = aiSaidText(q);
          const coverage = answerCoverage(q, players);
          const busy = busyId === q.questionId;
          const selectId = `sy-reveal-override-${q.questionId}`;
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

                <div className="sy-reveal__verdict">
                  <Chip tone={verdictTone(q.verdict)}>{verdictLabel(q.verdict)}</Chip>
                  {aiSaid ? (
                    <span className="sy-reveal__note">
                      {`${aiSaid}, overridden by ${
                        Object.prototype.hasOwnProperty.call(names, q.overriddenBy)
                          ? names[q.overriddenBy]
                          : 'a team member'
                      }`}
                    </span>
                  ) : null}
                  {coverage.total > 0 ? (
                    <Chip tone={coverage.partial ? 'warning' : 'neutral'} symbol="">
                      {`${coverage.answered} of ${coverage.total} players answered`}
                    </Chip>
                  ) : null}
                </div>

                {q.reason ? <p className="sy-reveal__reason">{q.reason}</p> : null}
                {q.fallback ? (
                  <Banner tone="warning">
                    The AI judge could not decide, so this question needs a human to review it.
                  </Banner>
                ) : null}

                <div className="sy-reveal__groups">
                  {(q.groups || []).map((group, index) => (
                    <section
                      key={`${q.questionId}-${index}`}
                      className="sy-reveal__group"
                      aria-label={groupTitle(group, index)}
                    >
                      <h4 className="sy-reveal__outcome">{groupTitle(group, index)}</h4>
                      <ul className="sy-reveal__answers">
                        {(group.answers || []).map((answer, i) => {
                          const author = answerAuthor(answer);
                          return (
                            <li key={`${answer.accountId || answer.role}-${i}`} className="sy-reveal__answer">
                              <span className="sy-reveal__author">{labelFor(author, names)}</span>
                              <p className="sy-reveal__text">{answer.text}</p>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ))}
                </div>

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
            Start resolution
          </Button>
          <p className="sy-reveal__hint">Choose the agreed behavior for each question and draft examples.</p>
        </footer>
      ) : null}
    </section>
  );
}
