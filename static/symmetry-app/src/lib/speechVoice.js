/**
 * Pure speech synthesis voice-selection, sentence-chunking, and lip-sync helpers.
 *
 * Uses zero network requests and zero external APIs: everything runs through the
 * browser's built-in Web Speech API (`window.speechSynthesis`).
 */

const MALE_VOICE_NAMES = [
  'david', 'mark', 'george', 'daniel', 'alex', 'fred', 'aaron', 'arthur',
  'oliver', 'ryan', 'andrew', 'brian', 'christopher', 'eric', 'guy', 'roger',
  'steffan', 'liam', 'thomas', 'lee', 'rishi', 'gordon', 'reed', 'rocko',
  'eddy', 'jacques', 'albert', 'bruce', 'junior', 'ralph', 'grandpa',
  'ravi', 'hemant', 'sean', 'james', 'richard', 'william', 'benjamin',
  'davis', 'tony', 'jason', 'brandon', 'steven', 'jacob',
];

const NATURAL_FEMALE_NAMES = [
  'ava', 'emma', 'jenny', 'aria', 'sonia', 'libby', 'clara', 'molly',
  'natasha', 'michelle', 'ana', 'maisie', 'neerja', 'samantha', 'allison',
  'zoe', 'nicky', 'serena', 'kate', 'karen', 'moira', 'tessa', 'claire',
  'stephanie', 'victoria', 'fiona', 'susan', 'shelley', 'sandy',
];

const OTHER_FEMALE_NAMES = [
  'zira', 'hazel', 'catherine', 'heera', 'veena', 'kathy', 'princess',
  'vicki', 'agnes', 'flo', 'grandma', 'google uk english female', 'google us english',
  'sfg', 'tpf', 'tpc', 'gba', 'gbb', 'gbc', 'iol', 'iob',
];

const MOUTH_SHAPES = Object.freeze(['rest', 'closed', 'slight', 'open', 'wide', 'round']);

function hasWord(haystack, word) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`, 'i').test(haystack);
}

/**
 * Scores a SpeechSynthesisVoice candidate for natural human female quality.
 * Higher score = better match. Male voices receive a heavy negative score.
 */
export function scoreFemaleVoice(voice, preferredLang = 'en') {
  if (!voice || typeof voice.name !== 'string') return -1000;
  const name = voice.name.toLowerCase();
  const uri = typeof voice.voiceURI === 'string' ? voice.voiceURI.toLowerCase() : '';
  const combined = `${name} ${uri}`;
  const lang = typeof voice.lang === 'string' ? voice.lang.toLowerCase() : '';

  let score = 0;

  const baseLang = String(preferredLang || 'en').toLowerCase().split('-')[0];
  if (lang === 'en-us' || lang === 'en-gb') score += 40;
  else if (lang.startsWith(`${baseLang}-`) || lang === baseLang) score += 30;
  else if (lang.startsWith('en')) score += 20;
  else if (lang) score -= 200;

  const saysFemale = /\bfemale\b|\bwoman\b/i.test(combined);
  const saysMale = !saysFemale && /\bmale\b|\bman\b|\bboy\b/i.test(combined);
  if (saysMale) return -500;
  if (MALE_VOICE_NAMES.some((m) => hasWord(combined, m))) return -400;

  if (NATURAL_FEMALE_NAMES.some((f) => hasWord(combined, f))) score += 120;
  else if (OTHER_FEMALE_NAMES.some((f) => combined.includes(f))) score += 80;
  else if (saysFemale) score += 75;

  // Strongly prefer neural / natural / enhanced / Google human voices over legacy SAPI5 voices.
  if (/\b(natural|neural|wavenet|studio)\b/i.test(combined)) score += 90;
  if (/\b(enhanced|premium)\b/i.test(combined)) score += 75;
  if (/\bonline\b/i.test(combined)) score += 35;
  if (/\bgoogle\b/i.test(combined)) score += 45;

  if (/\b(espeak|robot|novelty|whisper|trinoids|zarvox|boing|bubbles|cellos|deranged|hysterical)\b/i.test(combined)) {
    score -= 300;
  }

  if (voice.localService === true) score += 5;
  if (/\bcompact\b/i.test(combined)) score -= 15;

  return score;
}

/**
 * Picks the most human-sounding female voice from `voices` (desktop or mobile)
 * and returns tuning parameters `{ voice, pitch, rate, isKnownFemale, isNatural, localFallback }`.
 *
 * Neural/Google/Enhanced voices stay at pitch 1.0 and rate 1.0 because pitch-shifting
 * a neural voice degrades its natural human timbre.
 */
export function pickBestFemaleVoice(voices, preferredLang = 'en') {
  const list = Array.isArray(voices) ? voices.filter(Boolean) : [];
  if (list.length === 0) {
    return { voice: null, pitch: 1.0, rate: 1.0, isKnownFemale: false, isNatural: false, localFallback: null };
  }

  const ranked = list
    .map((voice) => ({ voice, score: scoreFemaleVoice(voice, preferredLang) }))
    .sort((a, b) => b.score - a.score);

  const best = ranked[0];
  const localBest = ranked.find((item) => item.voice.localService === true && item.score > -200);
  const combined = `${best.voice.name || ''} ${best.voice.voiceURI || ''}`.toLowerCase();
  const isKnownFemale = best.score >= 75;
  const isNatural = /\b(natural|neural|enhanced|premium|google|wavenet|studio)\b/i.test(combined);

  return {
    voice: best.voice,
    pitch: isNatural ? 1.0 : isKnownFemale ? 1.05 : 1.08,
    rate: isNatural ? 1.0 : 0.98,
    isKnownFemale,
    isNatural,
    localFallback: localBest && localBest.voice !== best.voice ? localBest.voice : null,
  };
}

/**
 * Splits narration into natural sentences while tracking exact [start, end]
 * indices in the original display string so speech and text typing stay locked.
 */
export function splitIntoSentences(text) {
  if (typeof text !== 'string' || !text.trim()) return [];
  const segments = [];
  const regex = /[^.!?]+(?:[.!?]+|$)/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    const raw = match[0];
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const leadingSpaces = raw.length - raw.trimStart().length;
    const start = match.index + leadingSpaces;
    const end = start + trimmed.length;
    segments.push({ text: trimmed, start, end });
  }
  return segments;
}

/**
 * Formats a sentence for natural spoken delivery without changing the visible text.
 */
export function formatForSpeech(text) {
  if (typeof text !== 'string') return '';
  return text
    .replace(/\b([A-Z]{2,})-(\d+)\b/g, '$1 $2')
    .replace(/\s*\/\s*/g, ', ')
    .replace(/\b([a-z]+(?:_[a-z]+)+)\b/g, (m) => m.replace(/_/g, ' '))
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Maps a character position in a spoken sentence back to the original display
 * sentence end index so typed text follows the voice word-by-word accurately.
 */
export function mapSpeechOffsetToDisplayEnd(displaySegment, speechSegment, speechCharEnd) {
  if (!displaySegment) return 0;
  if (!speechSegment) return displaySegment.length;
  if (speechCharEnd >= speechSegment.length) return displaySegment.length;
  const ratio = Math.max(0, Math.min(1, speechCharEnd / Math.max(1, speechSegment.length)));
  const approx = Math.round(ratio * displaySegment.length);
  // Snap forward to the end of the current display word for crisp word-by-word sync.
  let pos = approx;
  while (pos < displaySegment.length && !/[\s,.;:!?'"()-]/.test(displaySegment[pos])) {
    pos += 1;
  }
  return pos;
}

/**
 * Finds the word spanning or immediately following `charIndex` in `text`.
 */
export function findWordAtCharIndex(text, charIndex = 0) {
  if (typeof text !== 'string' || text.length === 0) {
    return { word: '', start: 0, end: 0 };
  }
  const safe = Math.max(0, Math.min(text.length - 1, Math.trunc(Number(charIndex) || 0)));

  let pos = safe;
  while (pos < text.length && /[\s,.;:!?'"()-]/.test(text[pos])) {
    pos += 1;
  }
  if (pos >= text.length) {
    return { word: '', start: safe, end: safe };
  }

  let start = pos;
  while (start > 0 && !/[\s,.;:!?'"()-]/.test(text[start - 1])) {
    start -= 1;
  }
  let end = pos;
  while (end < text.length && !/[\s,.;:!?'"()-]/.test(text[end])) {
    end += 1;
  }

  return { word: text.slice(start, end), start, end };
}

/**
 * Maps a word and normalized progress [0, 1) within that word to a robot mouth
 * viseme ('closed' | 'slight' | 'open' | 'wide' | 'round').
 */
export function mouthShapeForWord(word, progress = 0) {
  if (typeof word !== 'string' || word.trim() === '') return 'closed';
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return 'closed';

  const ratio = Number.isFinite(progress) ? Math.max(0, Math.min(0.999, progress)) : 0;
  const idx = Math.floor(ratio * clean.length);
  const ch = clean[idx];

  if (ch === 'o' || ch === 'u' || ch === 'w' || ch === 'q') return 'round';
  if (ch === 'a') return 'wide';
  if (ch === 'e' || ch === 'i' || ch === 'y') return 'open';
  if (ch === 'p' || ch === 'b' || ch === 'm') return 'closed';
  return 'slight';
}

export { MOUTH_SHAPES };
