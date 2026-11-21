import React, { useCallback, useEffect, useState } from 'react';
import {
  Box,
  Button,
  ErrorMessage,
  Heading,
  HelperMessage,
  Inline,
  Label,
  LoadingButton,
  Lozenge,
  RadioGroup,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
  Textfield,
  TextArea,
} from '@forge/react';
import ErrorPanel from '../components/ErrorPanel';
import { callResolver } from '../callResolver';
import { toDisplayError } from '../errorHelpers';
import {
  MAX_READING_LENGTH,
  VERDICT_OPTIONS,
  chooseStoryKey,
  needsClarify,
  pickBugStep,
  validateReading,
  verdictAppearance,
} from '../bugCheckHelpers';

/**
 * Bug check view for Bug issues (R-TB-4.5, R-TB-5.1, R-TB-6.5, R-TB-7.1).
 *
 * Steps (chosen by `pickBugStep` from the server's status):
 *   START   -> no bug check yet: button calls `startBugCheck`.
 *   LINK    -> pick a suggested story (or type a key), then `linkStory`.
 *   READING -> developer writes a private reading, then `submitReading`.
 *   WAITING -> the AI comparison runs in the background; Refresh to check.
 *   VERDICT -> verdict, both texts side by side, clarify prompt, override.
 *
 * The bug key and the caller's identity are never sent: the server reads both
 * from the signed Forge context. The server also hides the reading from other
 * people until the check is complete, so this view just shows what it gets.
 */

const readingLength = (text) => (typeof text === 'string' ? text.length : 0);

const BugCheckView = () => {
  // `view` is the getBugCheck result, or null when no bug check exists yet.
  const [view, setView] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  // Errors from actions (start, link, submit, override).
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const [suggestions, setSuggestions] = useState([]);
  const [selectedStory, setSelectedStory] = useState('');
  const [typedStory, setTypedStory] = useState('');
  const [reading, setReading] = useState('');
  const [showReadingError, setShowReadingError] = useState(false);

  // Loads the bug check. NOT_FOUND just means "not started yet".
  const load = useCallback(async () => {
    setIsLoading(true);
    const outcome = await callResolver('getBugCheck', {});
    if (outcome.ok) {
      setView(outcome.result);
      setLoadError(null);
    } else if (toDisplayError(outcome.error).code === 'NOT_FOUND') {
      setView(null);
      setLoadError(null);
    } else {
      setLoadError(outcome.error);
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const step = pickBugStep(view);

  // Suggestions load once when we reach the LINK step. A failure only hides
  // the list: the manual key field still works.
  useEffect(() => {
    if (step !== 'LINK') return undefined;
    let cancelled = false;
    callResolver('suggestStories', {}).then((outcome) => {
      if (cancelled) return;
      const list = outcome.ok && outcome.result && Array.isArray(outcome.result.suggestions)
        ? outcome.result.suggestions
        : [];
      setSuggestions(list);
    });
    return () => {
      cancelled = true;
    };
  }, [step]);

  // Runs one action, shows its error, then reloads the view on success.
  const act = async (name, payload) => {
    setBusy(true);
    setError(null);
    const outcome = await callResolver(name, payload);
    setBusy(false);
    if (!outcome.ok) {
      setError(outcome.error);
      return false;
    }
    await load();
    return true;
  };

  if (isLoading && !view) {
    return <Spinner label="Loading bug check" />;
  }
  if (loadError) {
    return <ErrorPanel error={loadError} onRetry={load} isRetrying={isLoading} />;
  }

  const actionError = error ? <ErrorPanel error={error} /> : null;

  // ---- START ------------------------------------------------------------
  if (step === 'START') {
    return (
      <Stack space="space.150">
        <Heading size="medium">Bug check</Heading>
        <Text>
          Check that your reading of this bug matches what QA reported and what the team agreed on.
        </Text>
        {actionError}
        <Inline>
          <LoadingButton appearance="primary" isLoading={busy} onClick={() => act('startBugCheck', {})}>
            Start bug check
          </LoadingButton>
        </Inline>
      </Stack>
    );
  }

  // ---- LINK -------------------------------------------------------------
  if (step === 'LINK') {
    const storyKey = chooseStoryKey(selectedStory, typedStory);
    const options = suggestions.map((s) => ({
      name: 'story',
      value: s.key,
      label: s.summary ? `${s.key}: ${s.summary}` : s.key,
    }));
    return (
      <Stack space="space.150">
        <Heading size="medium">Which story is this bug about?</Heading>
        {options.length > 0 ? (
          <RadioGroup
            name="suggested-story"
            options={options}
            value={selectedStory}
            isDisabled={busy}
            onChange={(e) => setSelectedStory(e && e.target ? e.target.value : '')}
          />
        ) : (
          <HelperMessage>No suggested stories with agreed examples. Enter a story key below.</HelperMessage>
        )}
        <Label labelFor="bug-story-key">Or enter a story key</Label>
        <Textfield
          id="bug-story-key"
          placeholder="ABC-123"
          value={typedStory}
          isDisabled={busy}
          onChange={(e) => setTypedStory(e.target.value)}
        />
        {actionError}
        <Inline>
          <LoadingButton
            appearance="primary"
            isLoading={busy}
            isDisabled={!storyKey}
            onClick={() => act('linkStory', { storyKey })}
          >
            Link story
          </LoadingButton>
        </Inline>
      </Stack>
    );
  }

  // ---- READING ----------------------------------------------------------
  if (step === 'READING') {
    const readingError = showReadingError ? validateReading(reading) : null;
    const submit = async () => {
      setShowReadingError(true);
      if (validateReading(reading)) return;
      const ok = await act('submitReading', { reading: reading.trim() });
      if (ok) setReading('');
    };
    return (
      <Stack space="space.150">
        <Heading size="medium">What do you think is broken?</Heading>
        {view.noExamples ? (
          <SectionMessage appearance="information">
            <Text>
              {`${view.storyKey || 'The linked story'} has no agreed examples, so the comparison will rely on the bug report alone.`}
            </Text>
          </SectionMessage>
        ) : null}
        <Text>Write your own reading first. Only you can see it until the check is done.</Text>
        <Label labelFor="bug-reading">Your reading</Label>
        <TextArea
          id="bug-reading"
          value={reading}
          isDisabled={busy}
          onChange={(e) => setReading(e.target.value)}
        />
        <HelperMessage>{`${readingLength(reading)} of ${MAX_READING_LENGTH} characters`}</HelperMessage>
        {readingError ? <ErrorMessage>{readingError}</ErrorMessage> : null}
        {actionError}
        <Inline>
          <LoadingButton appearance="primary" isLoading={busy} onClick={submit}>
            Submit reading
          </LoadingButton>
        </Inline>
      </Stack>
    );
  }

  // ---- WAITING ----------------------------------------------------------
  if (step === 'WAITING') {
    return (
      <Stack space="space.150">
        <Inline space="space.100" alignBlock="center">
          <Spinner label="Comparing" />
          <Heading size="medium">Comparing your reading with the QA report</Heading>
        </Inline>
        <Text>This usually takes a few seconds.</Text>
        {actionError}
        <Inline>
          <Button isDisabled={isLoading} onClick={load}>
            Refresh
          </Button>
        </Inline>
      </Stack>
    );
  }

  // ---- VERDICT ----------------------------------------------------------
  const { label, appearance } = verdictAppearance(view.verdict);
  const qa = view.qaReport || {};
  const override = async (option) => {
    if (!option || option.value === view.verdict) return;
    await act('overrideBugVerdict', { verdict: option.value });
  };
  return (
    <Stack space="space.150">
      <Inline space="space.100" alignBlock="center">
        <Heading size="medium">Bug check result</Heading>
        <Lozenge appearance={appearance}>{label}</Lozenge>
      </Inline>

      {view.reason ? <Text>{view.reason}</Text> : null}

      {needsClarify(view.verdict) ? (
        <SectionMessage appearance="warning" title="Clarify with QA before starting">
          <Text>Your reading and the QA report may not describe the same problem.</Text>
        </SectionMessage>
      ) : null}

      <Inline space="space.200" alignBlock="start">
        <Box>
          <Stack space="space.050">
            <Text weight="bold">Developer reading</Text>
            <Text>{view.reading || ''}</Text>
          </Stack>
        </Box>
        <Box>
          <Stack space="space.050">
            <Text weight="bold">QA bug report</Text>
            <Text>{qa.summary || ''}</Text>
            <Text>{qa.description || ''}</Text>
          </Stack>
        </Box>
      </Inline>

      <Stack space="space.050">
        <Label labelFor="bug-verdict-override">Change the verdict</Label>
        <Select
          inputId="bug-verdict-override"
          options={VERDICT_OPTIONS}
          placeholder="Override"
          isDisabled={busy}
          onChange={override}
        />
      </Stack>
      {actionError}
    </Stack>
  );
};

export default BugCheckView;
