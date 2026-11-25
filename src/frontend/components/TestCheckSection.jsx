import React, { useCallback, useEffect, useState } from 'react';
import { Spinner, Stack } from '@forge/react';
import TestCheckForm from './TestCheckForm';
import TestCheckResult from './TestCheckResult';
import { callResolver } from '../callResolver';
import { buildViewModel } from '../agreedExamplesHelpers';

/**
 * "Test check" block for the issue panel (R-TB-1.1, R-TB-3.1).
 *
 * It loads two things with resolvers (the server reads the issue from the
 * signed Forge context, so no issue key is sent):
 *   - `getAgreedExamples`: only to tell the form whether examples exist.
 *   - `getTestCheck`: the latest check of this issue, or null when none.
 *
 * Both reads are optional: if one fails, the section still shows the form
 * (the server stays the gatekeeper on submit).
 */
const TestCheckSection = () => {
  const [loading, setLoading] = useState(true);
  const [agreed, setAgreed] = useState(null);
  const [hasExamples, setHasExamples] = useState(true);
  const [result, setResult] = useState(null);

  const loadResult = useCallback(async () => {
    const outcome = await callResolver('getTestCheck', {});
    setResult(outcome.ok ? outcome.result || null : null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [examples, check] = await Promise.all([
        callResolver('getAgreedExamples', {}),
        callResolver('getTestCheck', {}),
      ]);
      if (cancelled) return;
      if (examples.ok) {
        setAgreed(examples.result || null);
        const vm = buildViewModel({ agreed: examples.result });
        setHasExamples(vm.kind === 'OK');
      }
      setResult(check.ok ? check.result || null : null);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) return <Spinner label="Loading test check" />;

  return (
    <Stack space="space.200">
      <TestCheckForm hasExamples={hasExamples} onSubmitted={loadResult} />
      <TestCheckResult result={result} agreed={agreed} onRefresh={loadResult} />
    </Stack>
  );
};

export default TestCheckSection;
