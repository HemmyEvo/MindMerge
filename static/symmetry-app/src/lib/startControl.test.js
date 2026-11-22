import { startControls } from './startControl';

const ready = (phase, isMember = true) => ({ status: 'ready', phase, isMember });
const idle = { status: 'idle' };

describe('startControls', () => {
  it('shows Start when there is no round and start is idle', () => {
    expect(startControls({ summary: ready('NONE'), start: idle })).toEqual({
      showStart: true, secondary: 'NONE', notice: null,
    });
  });

  it('shows Start again after a failed start', () => {
    expect(startControls({ summary: ready('NONE'), start: { status: 'error' } }).showStart).toBe(true);
  });

  it('hides Start while starting and after success', () => {
    expect(startControls({ summary: ready('NONE'), start: { status: 'starting' } })).toEqual({
      showStart: false, secondary: 'NONE', notice: 'STARTING',
    });
    expect(startControls({ summary: ready('NONE'), start: { status: 'done' } })).toEqual({
      showStart: false, secondary: 'NONE', notice: 'STARTED',
    });
  });

  it('offers Open round to a member of an active round', () => {
    expect(startControls({ summary: ready('ACTIVE', true), start: idle })).toEqual({
      showStart: false, secondary: 'OPEN_ROUND', notice: null,
    });
  });

  it('tells a non-member a round exists', () => {
    expect(startControls({ summary: ready('ACTIVE', false), start: idle })).toEqual({
      showStart: false, secondary: 'NONE', notice: 'EXISTS',
    });
  });

  it('offers View agreed examples for a done round', () => {
    expect(startControls({ summary: ready('DONE'), start: idle })).toEqual({
      showStart: false, secondary: 'VIEW_EXAMPLES', notice: 'DONE',
    });
  });

  it('never shows Start while loading, on error or when idle', () => {
    expect(startControls({ summary: { status: 'loading' }, start: idle })).toEqual({
      showStart: false, secondary: 'NONE', notice: 'LOADING',
    });
    expect(startControls({ summary: { status: 'error' }, start: idle })).toEqual({
      showStart: false, secondary: 'NONE', notice: 'ERROR',
    });
    expect(startControls({ summary: idle, start: idle })).toEqual({
      showStart: false, secondary: 'NONE', notice: null,
    });
  });
});
