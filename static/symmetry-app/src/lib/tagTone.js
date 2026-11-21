/**
 * Maps the prototype's tag tone names (blue, green, red, amber, ai, grey) to
 * the tone names `Chip` understands. Chip tone names pass through unchanged,
 * and anything unknown becomes 'neutral'.
 */
const TAG_TO_CHIP = {
  blue: 'info',
  green: 'success',
  red: 'danger',
  amber: 'warning',
  ai: 'ai',
  grey: 'grey',
};

const CHIP_TONES = ['neutral', 'info', 'success', 'warning', 'danger', 'discovery', 'brand', 'ai', 'grey'];

export function chipToneFor(tone) {
  if (typeof tone !== 'string') return 'neutral';
  if (Object.prototype.hasOwnProperty.call(TAG_TO_CHIP, tone)) return TAG_TO_CHIP[tone];
  return CHIP_TONES.includes(tone) ? tone : 'neutral';
}
