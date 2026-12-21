import React from 'react';
import { Box, Button, Heading, Inline, List, ListItem, Lozenge, SectionMessage, Stack, Strong, Text } from '@forge/react';

/**
 * Shows the story risk check (R-RE-5.2).
 *
 * Props contract:
 *   risk {object|null}  `{ level: 'LOW'|'MEDIUM'|'HIGH', flags: [{ code, detail }] }`
 *                       Null means "not available": we render nothing.
 *
 * Only @forge/react components are used (no div/span/strong/Table).
 */

// Lozenge "appearance" per risk level: green, amber/blue "moved", red.
const LEVEL_APPEARANCE = {
  LOW: 'success',
  MEDIUM: 'moved',
  HIGH: 'removed',
};

/**
 * Turns one risk flag into a readable sentence. Kept as a plain function so
 * the wording lives in one place. Unknown codes fall back to the raw code, so
 * a new flag added on the server never crashes the panel.
 */
export function describeFlag(flag) {
  const detail = (flag && flag.detail) || {};
  switch (flag && flag.code) {
    case 'VAGUE_WORDS':
      return `Vague wording that people may read differently: ${(detail.words || []).join(', ')}`;
    case 'MISSING_ACCEPTANCE_CRITERIA':
      return 'No acceptance criteria found on this story.';
    case 'PAST_BUGS_IN_COMPONENT':
      return `Past bugs in the same area: ${(detail.bugKeys || []).join(', ')}`;
    default:
      return String((flag && flag.code) || 'Unknown risk flag');
  }
}

const RiskSummary = ({ risk, aiSuggestions, canDismiss = false, onDismissAiSuggestion, dismissBusyIndex = null }) => {
  if (!risk || !risk.level) return null;

  const flags = Array.isArray(risk.flags) ? risk.flags : [];
  const reasons = Array.isArray(risk.reasons) ? risk.reasons : [];
  const suggestions = Array.isArray(aiSuggestions) ? aiSuggestions : [];
  const hasScore = typeof risk.score === 'number';
  const threshold = typeof risk.threshold === 'number' ? risk.threshold : 6;

  return (
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center">
        <Heading size="small">Story risk</Heading>
        <Lozenge appearance={LEVEL_APPEARANCE[risk.level] || 'default'}>{risk.level}</Lozenge>
        {hasScore ? (
          <Lozenge appearance={risk.score >= threshold ? 'moved' : 'default'}>
            {`Score ${risk.score} · Threshold ${threshold}`}
          </Lozenge>
        ) : null}
      </Inline>
      {risk.level === 'LOW' && flags.length === 0 && reasons.length === 0 ? (
        <SectionMessage appearance="success">
          <Text>This story looks clear. An alignment can still catch hidden assumptions.</Text>
        </SectionMessage>
      ) : reasons.length > 0 ? (
        <List>
          {reasons.map((r, index) => (
            <ListItem key={`${r.code}-${index}`}>{`+${r.points} · ${r.label}`}</ListItem>
          ))}
        </List>
      ) : (
        <List>
          {flags.map((flag, index) => (
            <ListItem key={`${flag.code}-${index}`}>{describeFlag(flag)}</ListItem>
          ))}
        </List>
      )}
      {suggestions.length > 0 ? (
        <Stack space="space.100">
          {suggestions.map((s) => (
            <Box key={s.index} padding="space.100" backgroundColor="color.background.discovery">
              <Stack space="space.050">
                <Inline space="space.100" alignBlock="center" spread="space-between">
                  <Inline space="space.100" alignBlock="center">
                    <Lozenge appearance="new">AI suggestion</Lozenge>
                    <Strong>{s.label}</Strong>
                  </Inline>
                  {canDismiss && onDismissAiSuggestion ? (
                    <Button
                      appearance="subtle"
                      spacing="compact"
                      isDisabled={dismissBusyIndex === s.index}
                      onClick={() => onDismissAiSuggestion(s.index)}
                    >
                      Dismiss
                    </Button>
                  ) : null}
                </Inline>
                <Text>{s.reason}</Text>
                <Text>Advice only · doesn&apos;t change the risk score</Text>
              </Stack>
            </Box>
          ))}
        </Stack>
      ) : null}
    </Stack>
  );
};

export default RiskSummary;
