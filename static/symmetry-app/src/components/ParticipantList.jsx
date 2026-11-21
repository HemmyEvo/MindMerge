import '../styles/SideCard.css';
import Chip from './Chip';

// Status text to chip tone. The text is always shown, so color is not the only signal.
const STATUS_TONE = { Answered: 'success', 'Not yet': 'warning', Invited: 'grey' };

/**
 * Participant rows: name and role on the left, a status tag on the right.
 * Build `participants` with `buildParticipants` from lib/participants.js. That
 * helper never includes answer text, and neither does this component.
 *
 * Props:
 *  - participants: [{ key?, label, role, status }]
 */
export default function ParticipantList({ participants = [] }) {
  const list = Array.isArray(participants) ? participants : [];
  if (list.length === 0) return <p className="sy-people__empty">No participants yet.</p>;
  return (
    <ul className="sy-people">
      {list.map((p, index) => (
        <li key={p.key || index} className="sy-people__row">
          <span className="sy-people__who">
            <span className="sy-people__name">{p.label}</span>
            {p.role ? <span className="sy-people__role">{p.role}</span> : null}
          </span>
          {p.status ? <Chip tone={STATUS_TONE[p.status] || 'neutral'}>{p.status}</Chip> : null}
        </li>
      ))}
    </ul>
  );
}
