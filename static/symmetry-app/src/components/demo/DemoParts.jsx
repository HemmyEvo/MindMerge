/**
 * Small building blocks shared by the demo scenes (R-GP-15.7).
 *
 * Every scene is static markup built from classes. Nothing here receives data
 * from the app, Jira or a resolver: the text is written in the scene itself.
 */

/** The made-up story used by every scene (matches the Codegeist FinTech story). */
export const DEMO_STORY = Object.freeze({ key: 'PAY-318', summary: 'Retry failed payment at checkout' });

/**
 * One named part of a scene. When the current beat names this part, it gets
 * the `is-highlight` class (CSS draws the ring). It is only a class on our own
 * mock markup, never on the real app.
 */
export function Part({ name, active, className = '', children }) {
  const classes = ['sy-demo__part', className, active === name ? 'is-highlight' : '']
    .filter(Boolean)
    .join(' ');
  return (
    <div className={classes} data-part={name}>
      {children}
    </div>
  );
}

/** A small colored label. The text always says what it means, never color alone. */
export function Chip({ tone = 'neutral', children }) {
  return <span className={`sy-demo__chip sy-demo__chip--${tone}`}>{children}</span>;
}

/** The story title line used at the top of several scenes. */
export function StoryLine() {
  return (
    <p className="sy-demo__story">
      <strong>{DEMO_STORY.key}</strong> {DEMO_STORY.summary}
    </p>
  );
}

/** A fake button. It is a span, so it cannot be clicked or focused. */
export function FakeButton({ children, primary = false }) {
  return (
    <span className={`sy-demo__button${primary ? ' sy-demo__button--primary' : ''}`}>{children}</span>
  );
}
