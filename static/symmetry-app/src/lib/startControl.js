// Pure logic for the Start page controls (Requirement 13).
//
// The page first loads a round summary for the selected story, then asks this
// function what to show. Keeping it pure means the "never show Start when a
// round exists" rule is easy to test without rendering anything.
//
// summary: { status: 'idle'|'loading'|'ready'|'error', phase?: 'NONE'|'ACTIVE'|'DONE', isMember?: boolean }
// start:   { status: 'idle'|'starting'|'done'|'error' }
//
// Returns:
//   showStart: true only for a ready summary with no round AND start idle/error
//   secondary: the extra button to show ('OPEN_ROUND' or 'VIEW_EXAMPLES')
//   notice:    the status message to show, or null

export function startControls({ summary, start } = {}) {
  const summaryStatus = summary && summary.status;
  const startStatus = (start && start.status) || 'idle';

  // Anything but a ready summary: no Start button (13.1, 13.5, 13.6).
  if (summaryStatus === 'loading') {
    return { showStart: false, secondary: 'NONE', notice: 'LOADING' };
  }
  if (summaryStatus === 'error') {
    return { showStart: false, secondary: 'NONE', notice: 'ERROR' };
  }
  if (summaryStatus !== 'ready') {
    // 'idle' (no story selected yet) or unknown input.
    return { showStart: false, secondary: 'NONE', notice: null };
  }

  // A finished round: show the agreed examples (13.3).
  if (summary.phase === 'DONE') {
    return { showStart: false, secondary: 'VIEW_EXAMPLES', notice: 'DONE' };
  }

  // A running round: members can open it, others only see that it exists (13.2, 13.7).
  if (summary.phase === 'ACTIVE') {
    if (summary.isMember) {
      return { showStart: false, secondary: 'OPEN_ROUND', notice: null };
    }
    return { showStart: false, secondary: 'NONE', notice: 'EXISTS' };
  }

  // Phase NONE. Hide the button while starting and after success (13.8).
  if (summary.phase === 'NONE') {
    if (startStatus === 'starting') {
      return { showStart: false, secondary: 'NONE', notice: 'STARTING' };
    }
    if (startStatus === 'done') {
      return { showStart: false, secondary: 'NONE', notice: 'STARTED' };
    }
    // idle or error: the user may start (or retry) (13.4).
    return { showStart: true, secondary: 'NONE', notice: null };
  }

  // Unknown phase: fail closed, no button.
  return { showStart: false, secondary: 'NONE', notice: null };
}
