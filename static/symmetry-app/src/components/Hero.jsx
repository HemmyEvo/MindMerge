import '../styles/Hero.css';

/**
 * Home hero: big title, lead text, and a slot for buttons or cards.
 * The title is the page h1.
 *
 * Props: title, lead, children
 */
export default function Hero({ title, lead, children }) {
  return (
    <section className="sy-hero">
      <h1 className="sy-hero__title">{title}</h1>
      {lead ? <p className="sy-hero__lead">{lead}</p> : null}
      {children ? <div className="sy-hero__body">{children}</div> : null}
    </section>
  );
}
