import '../styles/CodeBlock.css';

/**
 * Dark code block for Given / When / Then text (JetBrains Mono).
 * The text is rendered as plain React text inside <pre><code>, never as HTML.
 * The <pre> is focusable so keyboard users can scroll a long line.
 *
 * Props:
 *  - text: a string, OR
 *  - lines: an array of strings (joined with new lines)
 *  - label: caption above the block (optional, also its accessible name)
 */
export default function CodeBlock({ text, lines, label }) {
  const body = Array.isArray(lines) ? lines.join('\n') : typeof text === 'string' ? text : '';
  return (
    <figure className="sy-code">
      {label ? <figcaption className="sy-code__label">{label}</figcaption> : null}
      <pre className="sy-code__pre" tabIndex={0} aria-label={label || 'Code'}>
        <code>{body}</code>
      </pre>
    </figure>
  );
}
