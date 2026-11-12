/**
 * Static UI Kit compliance check (R-RE-5.1, R-RE-5.7).
 *
 * Forge UI Kit only renders components exported by `@forge/react`. A raw
 * HTML tag (<div>, <span> ...), a `<Table>` or an import from the
 * deprecated `@forge/ui` package makes the whole app fail to render, and
 * that failure only shows up at runtime inside Jira. This test reads every
 * .jsx file under src/frontend and fails fast instead.
 */
const fs = require('fs');
const path = require('path');

// UI Kit components allowed by AGENTS.md.
const ALLOWED_COMPONENTS = [
  'Badge', 'BarChart', 'Box', 'Button', 'ButtonGroup', 'Calendar', 'Checkbox', 'Code',
  'CodeBlock', 'DatePicker', 'EmptyState', 'ErrorMessage', 'Form', 'FormFooter',
  'FormHeader', 'FormSection', 'Heading', 'HelperMessage', 'HorizontalBarChart',
  'HorizontalStackBarChart', 'Icon', 'Inline', 'Label', 'LineChart', 'LinkButton', 'List',
  'ListItem', 'LoadingButton', 'Lozenge', 'Modal', 'ModalBody', 'ModalFooter',
  'ModalHeader', 'ModalTitle', 'ModalTransition', 'PieChart', 'ProgressBar',
  'ProgressTracker', 'Radio', 'RadioGroup', 'Range', 'Select', 'SectionMessage',
  'SectionMessageAction', 'SingleValueChart', 'Spinner', 'Stack', 'StackBarChart', 'Tab',
  'TabList', 'TabPanel', 'Tabs', 'Tag', 'TagGroup', 'TextArea', 'Textfield', 'TimePicker',
  'Toggle', 'Tooltip', 'Text', 'ValidMessage', 'RequiredAsterisk', 'Image', 'Link',
  'UserPicker', 'User', 'UserGroup', 'Em', 'Strike', 'Strong', 'Frame', 'DynamicTable',
  'InlineEdit', 'Popup', 'AdfRenderer',
];

// Non-component exports of @forge/react (verified against
// node_modules/@forge/react/out/index.d.ts).
const ALLOWED_NON_COMPONENTS = [
  'xcss', 'useProductContext', 'useConfig', 'useTheme', 'usePermissions',
  'useContentProperty', 'useSpaceProperty', 'useIssueProperty', 'useTranslation',
  'I18nProvider', 'useForm', 'useObjectStore',
];

const ALLOWED_FORGE_REACT = new Set([...ALLOWED_COMPONENTS, ...ALLOWED_NON_COMPONENTS]);

// Modules a UI Kit file may import from (relative paths are always fine).
const ALLOWED_PACKAGES = new Set(['react', '@forge/react', '@forge/bridge']);

const RAW_TAG_RE = /<([a-z][\w.-]*)(?=[\s/>])/g;

function findJsxFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return findJsxFiles(full);
    return entry.name.endsWith('.jsx') ? [full] : [];
  });
}

// Remove comments so words inside comments are not flagged.
function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

// Returns { from, names } for each import statement.
function parseImports(source) {
  const imports = [];
  const re = /import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"]/g;
  let m;
  while ((m = re.exec(source)) !== null) {
    const named = m[1].match(/\{([\s\S]*?)\}/);
    const names = named
      ? named[1].split(',').map((n) => n.trim().split(/\s+as\s+/)[0]).filter(Boolean)
      : [];
    imports.push({ from: m[2], names });
  }
  return imports;
}

const frontendDir = __dirname;
const files = findJsxFiles(frontendDir);
const toRel = (f) => path.relative(frontendDir, f).replace(/\\/g, '/');

describe('UI Kit compliance (src/frontend/**/*.jsx)', () => {
  test('finds the expected .jsx files', () => {
    const rel = files.map(toRel);
    expect(rel).toContain('index.jsx');
    expect(rel.some((f) => f.startsWith('views/'))).toBe(true);
    expect(rel.some((f) => f.startsWith('components/'))).toBe(true);
  });

  describe.each(files.map((f) => [toRel(f), f]))('%s', (_rel, file) => {
    const source = stripComments(fs.readFileSync(file, 'utf8'));

    test('uses no lowercase (raw HTML) JSX tags', () => {
      const tags = [...source.matchAll(RAW_TAG_RE)].map((m) => m[1]);
      expect(tags).toEqual([]);
    });

    test('does not use <Table> (use DynamicTable)', () => {
      expect(source).not.toMatch(/<Table\b/);
    });

    test('imports only from allowed modules', () => {
      const bad = parseImports(source)
        .filter((i) => !i.from.startsWith('.') && !ALLOWED_PACKAGES.has(i.from))
        .map((i) => i.from);
      expect(bad).toEqual([]);
      expect(source).not.toMatch(/@forge\/ui/);
      expect(source).not.toMatch(/react-dom/);
    });

    test('imports only allowed names from @forge/react', () => {
      const bad = parseImports(source)
        .filter((i) => i.from === '@forge/react')
        .flatMap((i) => i.names)
        .filter((n) => !ALLOWED_FORGE_REACT.has(n));
      expect(bad).toEqual([]);
    });

    test('uses React only for hooks, Fragment or StrictMode', () => {
      const bad = parseImports(source)
        .filter((i) => i.from === 'react')
        .flatMap((i) => i.names)
        .filter((n) => !/^use[A-Z]/.test(n) && n !== 'Fragment');
      expect(bad).toEqual([]);

      const badMembers = [...source.matchAll(/\bReact\.(\w+)/g)]
        .map((m) => m[1])
        .filter((n) => !/^use[A-Z]/.test(n) && !['Fragment', 'StrictMode'].includes(n));
      expect(badMembers).toEqual([]);
    });
  });

  test('the scan really detects violations (self-check)', () => {
    const sample = stripComments('const a = <div>x</div>; const b = <Table />;');
    expect([...sample.matchAll(RAW_TAG_RE)].length).toBe(1);
    expect(sample).toMatch(/<Table\b/);
  });
});
