import '../styles/Hero.css';

/**
 * One of the three Home cards (Story Check, Test Check, Judge Mode).
 * A native button, so it works with Enter and Space and shows the focus ring.
 * Navigation is the parent's job (`onOpen` calls the in-app router).
 *
 * Props:
 *  - icon: optional lucide-react component (for example ClipboardCheck), shown in a tile.
 *    Decorative, so it is hidden from screen readers.
 *  - title, text: visible text
 *  - onOpen: click handler
 *  - tag: optional small text such as "Soon"
 */
export default function FeatureCard({ icon: Icon, title, text, onOpen, tag }) {
  return (
    <button type="button" className="sy-feature" onClick={onOpen}>
      {Icon ? (
        <span className="sy-feature__icon" aria-hidden="true">
          <Icon size={20} aria-hidden="true" focusable="false" />
        </span>
      ) : null}
      <span className="sy-feature__title">{title}</span>
      {tag ? <span className="sy-feature__tag">{tag}</span> : null}
      <span className="sy-feature__text">{text}</span>
    </button>
  );
}
