import { useCallback, useEffect, useMemo, useState } from 'react';
import '../styles/AgreedExamplesView.css';
import Banner from '../components/Banner';
import Button from '../components/Button';
import Chip from '../components/Chip';
import { ROUTES } from '../lib/router';
import EmptyState from '../components/EmptyState';
import ErrorPanel from '../components/ErrorPanel';
import Spinner from '../components/Spinner';
import { getAgreedExamples, getUsers } from '../api/resolvers';
import { useResolverCall } from '../hooks/useResolverCall';
import { useAnnounce } from '../hooks/useAnnounce';
import { examplesToMarkdown } from '../lib/examplesMarkdown';
import { READ_ONLY_NOTE, SANDBOX_DETAIL, SANDBOX_NOTICE, buildViewModel, needsFetch } from '../shared/helpers';

const COPIED = 'Examples copied as Markdown.';
const COPY_FAILED = 'Could not copy automatically. Select the text in the box below and copy it yourself.';

/** Groups rows by question, keeping first-appearance order. */
function groupByQuestion(rows) {
  const groups = new Map();
  rows.forEach((row) => {
    if (!groups.has(row.question)) groups.set(row.question, []);
    groups.get(row.question).push(row);
  });
  return Array.from(groups, ([question, items]) => ({ question, items }));
}

/**
 * Read-only list of the approved Given / When / Then examples (R-GP-12.x).
 *
 * Data source follows the UI Kit view (`buildViewModel` / `needsFetch`):
 *  - Judge Mode round: `state.examples` (sandbox, nothing is read from Jira).
 *  - Any other case: `getAgreedExamples(issueKey)`; `state` only supplies the
 *    question texts.
 *
 * @param {object} props
 * @param {string} [props.issueKey]
 * @param {object} [props.state] round state from useRound
 * @param {(name: string, params?: object) => void} [props.navigate] when given,
 *   a "Go to Test Check" button is shown
 */
export default function AgreedExamplesView({ issueKey, state = null, navigate }) {
  const announce = useAnnounce();
  const fetchNeeded = needsFetch({ state, agreed: null });
  const key = issueKey || (state && state.round && state.round.issueKey) || '';

  const agreedCall = useResolverCall(getAgreedExamples);
  const usersCall = useResolverCall(getUsers);
  const [copyFailed, setCopyFailed] = useState(false);

  const { run: runAgreed } = agreedCall;
  const { run: runUsers } = usersCall;

  useEffect(() => {
    if (fetchNeeded && key) runAgreed(key);
  }, [fetchNeeded, key, runAgreed]);

  const agreed = agreedCall.data;
  const vm = useMemo(() => buildViewModel({ state, agreed }), [state, agreed]);

  // Best effort: show the approver's name. On failure the fallback text is used.
  const approvedBy = vm.approvedBy;
  useEffect(() => {
    if (approvedBy) runUsers([approvedBy]);
  }, [approvedBy, runUsers]);

  const markdown = useMemo(() => examplesToMarkdown(vm.rows), [vm.rows]);
  const groups = useMemo(() => groupByQuestion(vm.rows), [vm.rows]);

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopyFailed(false);
      announce(COPIED);
    } catch (e) {
      // Clipboard can be blocked inside the Jira iframe: show the text instead.
      setCopyFailed(true);
      announce(COPY_FAILED);
    }
  }, [markdown, announce]);

  if (fetchNeeded && !key) return null;
  if (fetchNeeded && (agreedCall.status === 'idle' || agreedCall.status === 'loading')) {
    return <Spinner label="Loading agreed examples" />;
  }
  if (fetchNeeded && agreedCall.status === 'error') {
    return <ErrorPanel error={agreedCall.error} onRetry={agreedCall.retry} />;
  }

  if (vm.kind === 'WARNING') {
    return (
      <section className="sy-agreed" aria-labelledby="sy-agreed-heading">
        <h2 id="sy-agreed-heading" className="sy-agreed__heading">
          {`Agreed examples · v${vm.version || 1}`}
        </h2>
        <Banner tone="warning" title="Agreed examples cannot be shown">
          {vm.warning}
        </Banner>
      </section>
    );
  }

  if (vm.kind === 'EMPTY') {
    return (
      <section className="sy-agreed sy-agreed--empty" aria-labelledby="sy-agreed-heading">
        <h2 id="sy-agreed-heading" className="sy-agreed__heading">
          {`Agreed examples · v${vm.version || 1}`}
        </h2>
        <EmptyState headingLevel={3} title="This story has not been aligned yet">
          When a PM approves examples for this story, they appear here.
        </EmptyState>
      </section>
    );
  }

  const users = usersCall.data && Array.isArray(usersCall.data.users) ? usersCall.data.users : [];
  const approver = users.find((u) => u && u.accountId === approvedBy);
  const approverName = approver && approver.displayName ? approver.displayName : 'the PM';

  return (
    <section className="sy-agreed" aria-labelledby="sy-agreed-heading">
      <div className="sy-agreed__head">
        <h2 id="sy-agreed-heading" className="sy-agreed__heading">
          {`Agreed examples · v${vm.version || 1}`}
        </h2>
        <div className="sy-agreed__actions">
          <Chip tone={state && state.round && state.round.stale ? 'red' : 'green'}>
            {state && state.round && state.round.stale ? 'Out of date' : 'Approved'}
          </Chip>
          <Button variant="secondary" size="sm" onClick={copy}>
            Copy as Markdown
          </Button>
        </div>
      </div>

      {state && state.round && state.round.stale ? (
        <Banner tone="error" title="Agreement out of date">
          The story changed after the team agreed. Reconfirm or start a new alignment before proceeding.
        </Banner>
      ) : (
        <Banner
          tone="success"
          title={`Agreement saved · v${vm.version || 1} · Saved to ${key || 'this issue'} in the MindMerge panel.`}
        >
          Next: the team estimates the agreed story. The AI coding agent reads this exact version through MCP before
          it builds.
        </Banner>
      )}

      {vm.sandbox ? (
        <Banner tone="info" title={SANDBOX_NOTICE}>
          {SANDBOX_DETAIL}.
        </Banner>
      ) : null}

      {approvedBy ? (
        <p className="sy-agreed__meta">
          Approved by <strong>{approverName}</strong>
          {vm.approvedAt ? ` on ${vm.approvedAt}` : ''}
        </p>
      ) : null}
      {vm.supersedes ? (
        <p className="sy-agreed__meta">These examples replace the ones from an earlier alignment.</p>
      ) : null}

      {copyFailed ? (
        <div className="sy-agreed__fallback">
          <Banner tone="warning">{COPY_FAILED}</Banner>
          <textarea
            className="sy-agreed__textarea"
            readOnly
            rows={8}
            value={markdown}
            aria-label="Examples as Markdown"
            onFocus={(event) => event.target.select()}
          />
        </div>
      ) : null}

      <div className="sy-agreed__groups">
        {groups.map((group) => (
          <div key={group.question} className="sy-agreed__group">
            <h3 className="sy-agreed__question">{group.question}</h3>
            <ul className="sy-agreed__list">
              {group.items.map((row, idx) => (
                <li key={`${group.question}-${idx}`} className="sy-agreed__card">
                  <div className="sy-agreed__row">
                    <span className="sy-agreed__kw sy-agreed__kw--given">Given</span>
                    <span className="sy-agreed__val">{row.given}</span>
                  </div>
                  <div className="sy-agreed__row">
                    <span className="sy-agreed__kw sy-agreed__kw--when">When</span>
                    <span className="sy-agreed__val">{row.when}</span>
                  </div>
                  <div className="sy-agreed__row">
                    <span className="sy-agreed__kw sy-agreed__kw--then">Then</span>
                    <span className="sy-agreed__val">{row.then}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {navigate ? (
        <p className="sy-agreed__next">
          <Button variant="secondary" onClick={() => navigate(ROUTES.testCheck)}>
            Go to Test Check
          </Button>
        </p>
      ) : null}

      {!vm.sandbox ? <p className="sy-agreed__note">{READ_ONLY_NOTE}</p> : null}
    </section>
  );
}
