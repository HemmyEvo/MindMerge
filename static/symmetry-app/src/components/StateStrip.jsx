import '../styles/Readings.css';
import Chip from './Chip';
import { chipToneFor } from '../lib/tagTone';

/**
 * A row of state chips, for example "Answers revealed" and "2 of 3 agreed".
 *
 * Props:
 *  - chips: [{ text, tone }] (tone: blue, green, red, amber, ai, grey)
 *  - label: accessible name of the list (default "Round state")
 */
export default function StateStrip({ chips = [], label = 'Alignment state' }) {
  const list = Array.isArray(chips) ? chips.filter((c) => c && c.text) : [];
  if (list.length === 0) return null;
  return (
    <ul className="sy-statestrip" aria-label={label}>
      {list.map((chip, index) => (
        <li key={`${chip.text}-${index}`}>
          <Chip tone={chipToneFor(chip.tone)}>{chip.text}</Chip>
        </li>
      ))}
    </ul>
  );
}
