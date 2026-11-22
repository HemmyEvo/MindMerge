import { useCallback, useEffect, useRef, useState } from 'react';
import { useAnnounce } from '../hooks/useAnnounce';
import { useMcpStatus } from '../hooks/useMcpStatus';
import { copyToClipboard } from '../lib/clipboard';
import { GUIDE_IMAGE_DIR, KIRO_GUIDE_STEPS, isLocalAssetPath } from '../lib/kiroGuide';
import { buildConfigSnippet, buildMcpUrl } from '../lib/mcpUrl';
import Button from './Button';
import ImageDialog from './ImageDialog';
import TourEngine from './TourEngine';
import '../styles/KiroGuide.css';

// Where the walkthrough saves the step in the browser (R-GP-10.6). The
// progress never goes to a resolver (R-GP-10.7).
const PROGRESS_KEY = 'symmetry.tour.mcp.v1';
// How long a copy button reads "Copied".
const COPIED_MS = 2000;

// __APP_ID__ is injected by Vite from manifest.yml. It is missing in unit
// tests, so the read is guarded (same pattern as ConnectionsView).
const BUILD_APP_ID = typeof __APP_ID__ !== 'undefined' ? __APP_ID__ : '';

/**
 * "Connect Kiro to Symmetry" walkthrough (R-GP-10; design D10).
 *
 * The Tour_Engine runs the seven steps one at a time (inline mode). A local
 * `viewMode` switches to a list of all steps and back. The page needs no
 * network call: the images are plain files from ./kiro-guide/.
 *
 * Props:
 *  - appId: optional override of the build-time app id (used by tests)
 */
export default function KiroGuide({ appId = BUILD_APP_ID }) {
  const announce = useAnnounce();
  const { state: mcpState } = useMcpStatus();
  const connected = mcpState === 'connected';

  // Both values are null when the app id is empty or not a valid id, so the
  // copy buttons and the JSON block can be hidden (design D10).
  const url = buildMcpUrl(appId);
  const config = url ? buildConfigSnippet(url) : null;

  const [viewMode, setViewMode] = useState('one'); // 'one' | 'all'
  const [copied, setCopied] = useState(''); // id of the button that just copied
  const [copyFailed, setCopyFailed] = useState(false);
  const [brokenImages, setBrokenImages] = useState({}); // step id -> true
  const [enlarged, setEnlarged] = useState(null); // step shown in the dialog
  const openerRef = useRef(null); // the button that opened the dialog
  const copiedTimer = useRef(null);

  // Clear the "Copied" timer on unmount.
  useEffect(() => () => clearTimeout(copiedTimer.current), []);

  const handleCopy = useCallback(
    async (id) => {
      const text = id === 'url' ? url : config;
      if (!text) return;
      const ok = await copyToClipboard(text);
      setCopyFailed(!ok);
      if (!ok) return;
      setCopied(id);
      announce('Copied');
      clearTimeout(copiedTimer.current);
      copiedTimer.current = setTimeout(() => setCopied(''), COPIED_MS);
    },
    [url, config, announce],
  );

  // One step: instructions, Done chip, copy buttons, JSON block, image.
  // Used by both the one-step card and the all-steps list.
  function renderStep(step, { showTitle }) {
    const imagePath = `${GUIDE_IMAGE_DIR}${step.image.file}`;
    const imageOk = isLocalAssetPath(imagePath) && !brokenImages[step.id];
    const showDone = step.doneWhenConnected === true && connected;

    return (
      <div className="sy-kiro-guide__step-body">
        {showTitle ? (
          <h3 className="sy-kiro-guide__step-title">
            {step.title}
            {showDone ? <span className="sy-kiro-guide__done">Done</span> : null}
          </h3>
        ) : showDone ? (
          <p>
            <span className="sy-kiro-guide__done">Done</span>
          </p>
        ) : null}

        {/* Every instruction in the picture is also written here (R-GP-10.15). */}
        <ol className="sy-kiro-guide__instructions">
          {step.instructions.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ol>

        {renderCopyArea(step)}

        <figure className="sy-kiro-guide__figure">
          {imageOk ? (
            <button
              type="button"
              className="sy-kiro-guide__image-button"
              aria-label={`Enlarge illustration: ${step.title}`}
              onClick={(event) => {
                openerRef.current = event.currentTarget;
                setEnlarged(step);
              }}
            >
              <img
                className="sy-kiro-guide__image"
                src={imagePath}
                alt={step.image.alt}
                loading="lazy"
                onError={() => setBrokenImages((prev) => ({ ...prev, [step.id]: true }))}
              />
            </button>
          ) : (
            <p className="sy-kiro-guide__note">The illustration could not be loaded.</p>
          )}
          {imageOk ? <figcaption className="sy-kiro-guide__caption">Illustration</figcaption> : null}
        </figure>
      </div>
    );
  }

  // URL, copy buttons and the JSON block for the steps that use them.
  function renderCopyArea(step) {
    const needsUrl = Array.isArray(step.copy) && step.copy.some((c) => c.id === 'url');
    const needsConfig = step.code === 'config';
    if (!needsUrl && !needsConfig) return null;

    // No app id: hide the buttons and the JSON, say why.
    if (!url) {
      return (
        <p className="sy-kiro-guide__note">
          The app id is not available in this build, so the server URL and the config cannot be
          shown here. The server URL ends with /forge/&lt;appId&gt; on mcp.atlassian.com.
        </p>
      );
    }

    return (
      <div className="sy-kiro-guide__copy-area">
        {needsUrl ? <p className="sy-kiro-guide__url">{url}</p> : null}
        {needsConfig ? <pre className="sy-kiro-guide__code">{config}</pre> : null}
        <div className="sy-kiro-guide__copy-row">
          {step.copy.map((c) => (
            <Button key={c.id} size="sm" variant="secondary" onClick={() => handleCopy(c.id)}>
              {copied === c.id ? 'Copied' : c.label}
            </Button>
          ))}
        </div>
        {copyFailed ? (
          <p className="sy-kiro-guide__note" role="status">
            Copying did not work in this browser. Select the text above and copy it by hand.
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="sy-kiro-guide">
      <div className="sy-kiro-guide__toolbar">
        {viewMode === 'one' ? (
          <Button size="sm" variant="subtle" onClick={() => setViewMode('all')}>
            Show all steps
          </Button>
        ) : (
          <Button size="sm" variant="subtle" onClick={() => setViewMode('one')}>
            Back to one step at a time
          </Button>
        )}
      </div>

      {viewMode === 'one' ? (
        <TourEngine
          mode="inline"
          steps={KIRO_GUIDE_STEPS}
          progressKey={PROGRESS_KEY}
          renderBody={(step) => renderStep(step, { showTitle: false })}
          dialogOpen={enlarged !== null}
          finishedText="You have finished the Kiro walkthrough."
          closedText="The walkthrough is closed."
        />
      ) : (
        <ol className="sy-kiro-guide__steps">
          {KIRO_GUIDE_STEPS.map((step, index) => (
            <li key={step.id} className="sy-kiro-guide__step">
              <p className="sy-kiro-guide__caption">{`Step ${index + 1} of ${KIRO_GUIDE_STEPS.length}`}</p>
              {renderStep(step, { showTitle: true })}
            </li>
          ))}
        </ol>
      )}

      <ImageDialog
        open={enlarged !== null}
        src={enlarged ? `${GUIDE_IMAGE_DIR}${enlarged.image.file}` : ''}
        alt={enlarged ? enlarged.image.alt : ''}
        onClose={() => setEnlarged(null)}
        returnFocusRef={openerRef}
      />
    </div>
  );
}
