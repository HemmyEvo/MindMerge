import '../styles/JudgeView.css';
import Banner from '../components/Banner';
import Card from '../components/Card';
import ChoiceCard from '../components/ChoiceCard';
import Chip from '../components/Chip';
import PageHead from '../components/PageHead';
import Readings from '../components/Readings';
import { isEnabled } from '../lib/capabilities';

// Hard-coded sample text. Nothing here is read from, or written to, Jira, and
// nothing is a real round (R-GP-16.3, R-GP-25.27).
const SAMPLE_STORY = 'As a shopper, I can apply a discount code at checkout so that I pay less.';
const SAMPLE_QUESTION = 'What happens if the shopper applies a second discount code to the same order?';
const SAMPLE_OPTIONS = [
  { value: 'replace', label: 'The second code replaces the first', detail: 'Only one code is active at a time.' },
  { value: 'reject', label: 'The second code is rejected', detail: 'An error message explains that one code is allowed.' },
  { value: 'stack', label: 'Both codes apply', detail: 'The discounts are added together.' },
];
const SAMPLE_READINGS = [
  { label: 'A', headline: 'Second code replaces the first', detail: 'The newest code wins.', who: 'Example reading', tone: 'blue' },
  { label: 'B', headline: 'Second code is rejected', detail: 'The first code stays.', who: 'Example reading', tone: 'amber' },
  { label: 'C', headline: 'Second code replaces the first', detail: 'Same outcome as A.', who: 'Example reading', tone: 'blue' },
];

/**
 * Judge Mode screen: a static, non-interactive preview (design.md "Judge Mode
 * (decision)"). It has no state, calls no resolver and sends no `mode`.
 * When the Judge Mode backend exists, flip `judgeMode` in lib/capabilities.js
 * and render the connected component here instead (R-GP-13.4).
 */
export default function JudgeView() {
  if (isEnabled('judgeMode')) return null;

  return (
    <div className="sy-judge">
      <PageHead
        eyebrow="Judge Mode"
        title="Judge Mode"
        subtitle="A sandbox round with sample data and simulated teammates."
      >
        <Chip tone="neutral" symbol="">Soon</Chip>
      </PageHead>

      <Banner tone="info" title="Example, not real data">
        This is a preview of how Judge Mode will look. Nothing here can be chosen, and nothing is saved or sent to Jira.
        The Judge Mode backend is not built yet.
      </Banner>

      <Card as="section" className="sy-judge__card" aria-labelledby="sy-judge-question">
        <p className="sy-judge__eyebrow">Sample story</p>
        <p>{SAMPLE_STORY}</p>
        <h2 id="sy-judge-question">{SAMPLE_QUESTION}</h2>
        {/* Native radios, all disabled: they are shown, never operated. */}
        <fieldset className="sy-judge__options" disabled>
          <legend className="sy-sr-only">Example answer options (disabled)</legend>
          {SAMPLE_OPTIONS.map((option) => (
            <ChoiceCard
              key={option.value}
              name="judge-preview"
              value={option.value}
              label={option.label}
              detail={option.detail}
              disabled
            />
          ))}
        </fieldset>
      </Card>

      <Card as="section" className="sy-judge__card" aria-labelledby="sy-judge-readings">
        <h3 id="sy-judge-readings">Example readings</h3>
        <Readings readings={SAMPLE_READINGS} />
      </Card>

      <Card as="section" className="sy-judge__card" aria-labelledby="sy-judge-score">
        <h3 id="sy-judge-score">Example score</h3>
        <p className="sy-judge__score">
          <span className="sy-judge__score-value">2 of 3</span>
          <span>example readings agree.</span>
        </p>
      </Card>
    </div>
  );
}
