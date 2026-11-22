import '../styles/PageHead.css';

/**
 * Page head: small eyebrow line, the page h1, a subtitle, and an actions slot.
 * Presentational only (no data fetching). All text is rendered as React text.
 *
 * Props:
 *  - eyebrow: short text above the title (optional)
 *  - title: the h1 text
 *  - subtitle: one line under the title (optional)
 *  - children: action buttons, shown on the right on wide screens
 */
export default function PageHead({ eyebrow, title, subtitle, children }) {
  return (
    // data-tour lets the Help tour highlight the page head of any screen.
    <header className="sy-pagehead" data-tour="page-head">
      <div className="sy-pagehead__text">
        {eyebrow ? <p className="sy-pagehead__eyebrow">{eyebrow}</p> : null}
        <h1 className="sy-pagehead__title">{title}</h1>
        {subtitle ? <p className="sy-pagehead__subtitle">{subtitle}</p> : null}
      </div>
      {children ? <div className="sy-pagehead__actions">{children}</div> : null}
    </header>
  );
}
