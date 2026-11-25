/**
 * Tests for the zero-API female voice selector, sentence chunking, and lip-sync visemes.
 */
import {
  MOUTH_SHAPES,
  findWordAtCharIndex,
  formatForSpeech,
  mapSpeechOffsetToDisplayEnd,
  mouthShapeForWord,
  pickBestFemaleVoice,
  scoreFemaleVoice,
  splitIntoSentences,
} from './speechVoice';

describe('pickBestFemaleVoice', () => {
  test('prefers natural female voices at pitch 1.0 over male or legacy voices', () => {
    const voices = [
      { name: 'Microsoft David - English (United States)', lang: 'en-US', localService: true },
      { name: 'Microsoft Zira - English (United States)', lang: 'en-US', localService: true },
      { name: 'Microsoft Ava Online (Natural) - English (United States)', lang: 'en-US', localService: false },
      { name: 'Google US English', lang: 'en-US', localService: false },
    ];
    const picked = pickBestFemaleVoice(voices);
    expect(picked.voice.name).toContain('Ava');
    expect(picked.isKnownFemale).toBe(true);
    expect(picked.isNatural).toBe(true);
    expect(picked.pitch).toBe(1.0);
    expect(picked.localFallback.name).toContain('Zira');
  });

  test('picks Apple enhanced/natural female voices on iOS/macOS mobile & desktop', () => {
    const voices = [
      { name: 'Daniel', lang: 'en-GB', localService: true },
      { name: 'Aaron', lang: 'en-US', localService: true },
      { name: 'Samantha', lang: 'en-US', localService: true },
      { name: 'Ava (Enhanced)', lang: 'en-US', localService: true },
    ];
    const picked = pickBestFemaleVoice(voices);
    expect(picked.voice.name).toBe('Ava (Enhanced)');
    expect(picked.isKnownFemale).toBe(true);
  });

  test('picks female Google TTS voice on Android mobile', () => {
    const voices = [
      { name: 'English United States', voiceURI: 'en-us-x-sfg-local', lang: 'en-US', localService: true },
      { name: 'Male English', voiceURI: 'en-us-x-iom-local', lang: 'en-US', localService: true },
    ];
    const picked = pickBestFemaleVoice(voices);
    expect(picked.voice.voiceURI).toBe('en-us-x-sfg-local');
    expect(picked.isKnownFemale).toBe(true);
  });

  test('rejects male voices with negative scores even when they say Natural', () => {
    const male = { name: 'Microsoft Andrew Online (Natural) - English (United States)', lang: 'en-US', localService: false };
    const female = { name: 'Microsoft Hazel - English (Great Britain)', lang: 'en-GB', localService: true };
    expect(scoreFemaleVoice(male)).toBeLessThan(0);
    expect(pickBestFemaleVoice([male, female]).voice.name).toContain('Hazel');
  });

  test('handles empty voice lists safely', () => {
    const picked = pickBestFemaleVoice([]);
    expect(picked.voice).toBeNull();
    expect(picked.pitch).toBe(1.0);
  });
});

describe('splitIntoSentences & formatForSpeech', () => {
  test('splits narration into sentences with exact display offsets', () => {
    const text = 'Hi there! Look at PAY-318. Ready?';
    const parts = splitIntoSentences(text);
    expect(parts).toHaveLength(3);
    expect(parts.map((p) => p.text)).toEqual(['Hi there!', 'Look at PAY-318.', 'Ready?']);
    expect(text.slice(parts[1].start, parts[1].end)).toBe('Look at PAY-318.');
  });

  test('expands Jira keys, slashes, and snake_case MCP tool names naturally', () => {
    expect(formatForSpeech('Start with PAY-318 and BUG-512.')).toBe('Start with PAY 318 and BUG 512.');
    expect(formatForSpeech('Use Given / When / Then and get_open_questions.')).toBe(
      'Use Given, When, Then and get open questions.',
    );
  });

  test('maps speech offset back to full display word boundary', () => {
    const disp = 'Start PAY-318 now.';
    const spch = formatForSpeech(disp);
    expect(mapSpeechOffsetToDisplayEnd(disp, spch, 9)).toBeGreaterThanOrEqual(9);
    expect(mapSpeechOffsetToDisplayEnd(disp, spch, spch.length)).toBe(disp.length);
  });
});

describe('findWordAtCharIndex & mouthShapeForWord', () => {
  test('extracts words across punctuation and maps vowels/consonants to valid visemes', () => {
    expect(findWordAtCharIndex('Hello, world!', 5).word).toBe('world');
    expect(mouthShapeForWord('open', 0.1)).toBe('round');
    expect(mouthShapeForWord('pay', 0.4)).toBe('wide');
    expect(mouthShapeForWord('pay', 0.0)).toBe('closed');
    expect(mouthShapeForWord('time', 0.4)).toBe('open');
    expect(mouthShapeForWord('', 0)).toBe('closed');
    expect(MOUTH_SHAPES).toContain(mouthShapeForWord('test', 0.2));
  });
});
