import '../styles/PageHead.css';

/**
 * Breadcrumb trail: "Projects / PROJ / PROJ-12".
 * Items with an `onClick` render as buttons (in-app navigation, no external
 * links). The last item is the current page.
 *
 * Props:
 *  - items: [{ label, onClick? }]
 */
export default function Crumbs({ items = [] }) {
  const list = Array.isArray(items) ? items.filter((i) => i && i.label) : [];
  return (
    <nav className="sy-crumbs" aria-label="Breadcrumb">
      <ol className="sy-crumbs__list">
        {list.map((item, index) => {
          const isLast = index === list.length - 1;
          return (
            <li key={`${item.label}-${index}`} className="sy-crumbs__item">
              {typeof item.onClick === 'function' && !isLast ? (
                <button type="button" className="sy-crumbs__link" onClick={item.onClick}>
                  {item.label}
                </button>
              ) : (
                <span className="sy-crumbs__current" aria-current={isLast ? 'page' : undefined}>
                  {item.label}
                </span>
              )}
              {isLast ? null : (
                <span className="sy-crumbs__sep" aria-hidden="true">
                  /
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
