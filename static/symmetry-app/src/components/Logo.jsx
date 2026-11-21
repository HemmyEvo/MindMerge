import '../styles/AppShell.css';

/**
 * Symmetry logo: a circle with a light left half and a blue right half.
 * Decorative only (the wordmark next to it carries the name), so it is hidden
 * from screen readers. Colors come from the CSS classes in AppShell.css, not
 * from inline styles.
 *
 * Props:
 *  - size: width and height in pixels (default 28)
 */
export default function Logo({ size = 28 }) {
  return (
    <svg
      className="sy-logo"
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      focusable="false"
    >
      {/* Left half: arc from top to bottom, closed along the vertical middle. */}
      <path className="sy-logo__left" d="M16 2 A14 14 0 0 0 16 30 Z" />
      {/* Right half. */}
      <path className="sy-logo__right" d="M16 2 A14 14 0 0 1 16 30 Z" />
    </svg>
  );
}
