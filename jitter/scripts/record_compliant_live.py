import json
import pathlib
import time
from playwright.sync_api import sync_playwright

SCRATCH = pathlib.Path(r'C:\Users\USER\.gemini\antigravity-cli\brain\ff5cb16f-99e4-4b99-bd38-0f0d880fe65b\scratch')
PROFILE_1 = str(SCRATCH / 'edge-profile')
OUT = pathlib.Path(r'C:\Users\USER\Desktop\Symmetry\symmetry-for-jira\jitter\real_demo\clips')
OUT.mkdir(parents=True, exist_ok=True)
FONT_URL = (pathlib.Path(r'C:\Users\USER\Desktop\Symmetry\symmetry-for-jira\jitter\real_demo\fonts\BricolageGrotesque.woff2')).as_uri()

APP_BASE = 'https://one-atlas-gxef.atlassian.net/jira/apps/1821caa6-467f-4397-a4e2-eb9147c1c451/c1f34870-5ce0-4062-8582-0f0d880fe65b'
ISSUE_URL = 'https://one-atlas-gxef.atlassian.net/browse/PLAT-33512'
SKILL_URL = 'https://github.com/HemmyEvo/MindMerge/blob/main/skills/mindmerge/SKILL.md'

MANIFEST = {}


def make_ctx(p):
    return p.chromium.launch_persistent_context(
        PROFILE_1,
        channel='msedge',
        headless=False,
        viewport={'width': 1920, 'height': 1080},
        record_video_dir=str(OUT),
        record_video_size={'width': 1920, 'height': 1080},
        ignore_default_args=['--enable-automation'],
        args=['--disable-blink-features=AutomationControlled', '--start-maximized'],
    )


def dismiss_cookies(page):
    try:
        btn = page.get_by_role('button', name='Accept all')
        if btn.is_visible(timeout=1800):
            btn.click()
            page.wait_for_timeout(400)
    except Exception:
        pass


def wait_app(page, timeout=60000):
    dismiss_cookies(page)
    frame = page.frame_locator('iframe').first
    frame.get_by_role('button', name='Home').wait_for(state='visible', timeout=timeout)
    return frame


def smooth_scroll(page, frame=None, total_px=360, steps=6):
    step = total_px // steps
    for _ in range(steps):
        if frame is not None:
            try:
                frame.locator('body').evaluate(f'window.scrollBy(0, {step})')
            except Exception:
                page.mouse.wheel(0, step)
        else:
            page.mouse.wheel(0, step)
        page.wait_for_timeout(240)


def save_video(page, ctx, filename, ready_t):
    vp = pathlib.Path(page.video.path())
    ctx.close()
    t = OUT / filename
    if t.exists():
        t.unlink()
    vp.rename(t)
    MANIFEST[filename] = round(max(0.0, ready_t), 2)
    print(f'SAVED: {t.name} (trim_start={MANIFEST[filename]}s)', flush=True)


def record_terminal_html(p, filename, title, lines_html, duration_s):
    html = f"""<!DOCTYPE html>
<html><head><meta charset="utf-8"><style>
@font-face {{ font-family: 'Bricolage Grotesque'; src: url('{FONT_URL}') format('woff2'); font-weight: 200 800; font-display: block; }}
* {{ box-sizing: border-box; }}
body {{
  margin: 0; width: 1920px; height: 1080px; background: #070B19; color: #E2E8F0;
  font-family: 'Bricolage Grotesque', sans-serif;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
}}
.term {{
  width: 1520px; background: #0F172A; border: 1px solid rgba(148,163,184,0.28);
  border-radius: 20px; box-shadow: 0 32px 90px rgba(0,0,0,0.55); overflow: hidden;
}}
.bar {{
  background: #1E293B; padding: 16px 24px; display: flex; align-items: center; justify-content: space-between;
  border-bottom: 1px solid rgba(148,163,184,0.18); font-size: 16px; font-weight: 700; color: #94A3B8;
}}
.dots {{ display: flex; gap: 9px; }}
.dot {{ width: 13px; height: 13px; border-radius: 999px; }}
.code {{
  padding: 34px 40px; font-family: 'Cascadia Code', 'JetBrains Mono', Consolas, monospace;
  font-size: 22px; line-height: 1.65; white-space: pre-wrap;
}}
.cmd {{ color: #60A5FA; font-weight: 700; }}
.ok {{ color: #4ADE80; font-weight: 700; }}
.warn {{ color: #FBBF24; font-weight: 700; }}
.err {{ color: #F87171; font-weight: 700; }}
.dim {{ color: #94A3B8; }}
</style></head><body>
<div class="term">
  <div class="bar">
    <div class="dots"><span class="dot" style="background:#EF4444"></span><span class="dot" style="background:#F59E0B"></span><span class="dot" style="background:#22C55E"></span></div>
    <div>{title}</div>
    <div>Atlassian MCP · PLAT-33512</div>
  </div>
  <div class="code">{lines_html}</div>
</div>
</body></html>"""
    hp = OUT / f'{filename}.html'
    hp.write_text(html, encoding='utf-8')
    browser = p.chromium.launch(headless=True)
    ctx = browser.new_context(viewport={'width': 1920, 'height': 1080}, record_video_dir=str(OUT), record_video_size={'width': 1920, 'height': 1080})
    page = ctx.new_page()
    page.goto(hp.as_uri(), wait_until='load')
    page.evaluate('() => document.fonts.ready')
    time.sleep(duration_s)
    vp = pathlib.Path(page.video.path())
    ctx.close()
    browser.close()
    t = OUT / filename
    if t.exists():
        t.unlink()
    vp.rename(t)
    MANIFEST[filename] = 0.0
    print(f'SAVED: {t.name}', flush=True)


def run():
    with sync_playwright() as p:
        # Scene 6: Intent Alignments ranked stories + PLAT-33512 Details (Score 16)
        ctx = make_ctx(p)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        t0 = time.time()
        page.goto(APP_BASE, wait_until='domcontentloaded', timeout=60000)
        frame = wait_app(page)
        frame.get_by_role('button', name='Intent Alignments').click()
        for _ in range(30):
            txt = frame.locator('body').inner_text()
            if 'PLAT-33512' in txt and 'Scoring project stories' not in txt:
                break
            page.wait_for_timeout(800)
        page.wait_for_timeout(600)
        ready_t = time.time() - t0
        page.wait_for_timeout(3500)
        plat_row = frame.locator('tr', has_text='PLAT-33512').first
        plat_row.get_by_role('button', name='Details').click()
        page.wait_for_timeout(5000)
        save_video(page, ctx, 'clip_06_intent_alignments.webm', ready_t)

        # Scene 7: Story Check (/start?issue=PLAT-33512) -> AI suggestion -> Q1
        ctx = make_ctx(p)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        t0 = time.time()
        page.goto(f'{APP_BASE}/start?issue=PLAT-33512', wait_until='domcontentloaded', timeout=60000)
        frame = wait_app(page)
        for _ in range(20):
            if 'Risk score' in frame.locator('body').inner_text():
                break
            page.wait_for_timeout(700)
        page.wait_for_timeout(500)
        ready_t = time.time() - t0
        page.wait_for_timeout(4500)
        smooth_scroll(page, frame, 420, 6)
        page.wait_for_timeout(4000)
        save_video(page, ctx, 'clip_07_start_and_q1.webm', ready_t)

        # Scene 8b & 10 & 12-13a: Clean MCP Terminal clips (zero logos, zero emails, zero tokens)
        record_terminal_html(
            p,
            'clip_08_mcp_terminal.webm',
            'MCP Client · Coding Agent Session',
            '<span class="cmd">&gt; mcp call mindmerge.get_open_questions</span> <span class="dim">{ "issueKey": "PLAT-33512" }</span>\n'
            '<span class="ok">← 3 open questions (status: OPEN · answers private)</span>\n'
            '  Q1: Bank times out after 10s — what order/payment state should customer see?\n\n'
            '<span class="cmd">&gt; mcp call mindmerge.submit_answer</span> <span class="dim">{ "issueKey": "PLAT-33512", "questionId": "q1" }</span>\n'
            '  answer: <span class="warn">"Mark payment FAILED after 10s timeout and allow retry."</span>\n'
            '<span class="ok">← Saved privately. Other players cannot see your answer before Reveal.</span>',
            8,
        )

        record_terminal_html(
            p,
            'clip_10_mcp_guardrail.webm',
            'MCP Guardrail · Before Team Approval',
            '<span class="cmd">&gt; mcp call mindmerge.get_agreed_examples</span> <span class="dim">{ "issueKey": "PLAT-33512" }</span>\n\n'
            '<span class="warn">← status: "OPEN", version: null, examples: []</span>\n'
            '<span class="err">  warning: "No approved examples exist. This story has not been aligned yet."</span>\n\n'
            '<span class="dim"># SKILL.md rule: Stop and ask the team. Do not guess or start building.</span>',
            9,
        )

        record_terminal_html(
            p,
            'clip_12_13_mcp_terminal.webm',
            'MCP Verification · Agreement v1 vs Reported Tests',
            '<span class="cmd">&gt; mcp call mindmerge.report_tests</span> <span class="dim">{ "issueKey": "PLAT-33512", "example_version": 1 }</span>\n'
            '<span class="cmd">&gt; mcp call mindmerge.get_test_check</span> <span class="dim">{ "issueKey": "PLAT-33512" }</span>\n'
            '<span class="err">← 2 CONTRADICTS:</span>\n'
            '  - timeout marked FAILED (agreed v1: show PENDING)\n'
            '  - retry creates duplicate charge (agreed v1: block retry until resolved)\n\n'
            '<span class="dim"># Agent revises reported test expectations and calls report_tests again...</span>\n'
            '<span class="cmd">&gt; mcp call mindmerge.get_test_check</span> <span class="dim">{ "issueKey": "PLAT-33512" }</span>\n'
            '<span class="ok">← 0 CONTRADICTS · 2 COVERED · 1 UNMATCHED (human review)</span>',
            13,
        )

        # Scene 11: Jira Issue Panel on PLAT-33512 (Version 1 Agreed)
        ctx = make_ctx(p)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        t0 = time.time()
        page.goto(ISSUE_URL, wait_until='domcontentloaded', timeout=60000)
        dismiss_cookies(page)
        page.wait_for_timeout(5500)
        ready_t = time.time() - t0
        smooth_scroll(page, None, 650, 8)
        page.wait_for_timeout(4500)
        save_video(page, ctx, 'clip_11_approve_and_panel.webm', ready_t)

        # Scene 14: MCP tools page + GitHub SKILL.md
        ctx = make_ctx(p)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        t0 = time.time()
        page.goto(APP_BASE, wait_until='domcontentloaded', timeout=60000)
        frame = wait_app(page)
        frame.get_by_role('button', name='MCP tools').click()
        page.wait_for_timeout(2000)
        ready_t = time.time() - t0
        page.wait_for_timeout(3500)
        smooth_scroll(page, frame, 420, 6)
        page.wait_for_timeout(2500)
        page.goto(SKILL_URL, wait_until='domcontentloaded', timeout=45000)
        page.wait_for_timeout(3500)
        smooth_scroll(page, None, 380, 6)
        save_video(page, ctx, 'clip_14_mcp_tools_and_skill.webm', ready_t)

        # Scene 15: Rovo Chat ("Start a MindMerge intent alignment for PLAT-33512")
        ctx = make_ctx(p)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        t0 = time.time()
        page.goto(APP_BASE, wait_until='domcontentloaded', timeout=60000)
        wait_app(page)
        ready_t = time.time() - t0
        try:
            rovo_btn = page.get_by_role('button', name='Ask Rovo')
            if rovo_btn.is_visible(timeout=4000):
                rovo_btn.click()
                page.wait_for_timeout(2500)
                inp = page.locator('textarea, [contenteditable="true"]').last
                if inp.is_visible(timeout=4000):
                    inp.fill('Start a MindMerge intent alignment for PLAT-33512')
                    page.keyboard.press('Enter')
                    page.wait_for_timeout(5500)
        except Exception as e:
            print('Rovo chat note:', e, flush=True)
        save_video(page, ctx, 'clip_15_rovo_chat.webm', ready_t)

        # Scene 18: Quick tour (Home, Intent Alignments, Test Check, Bug Check)
        ctx = make_ctx(p)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        t0 = time.time()
        page.goto(APP_BASE, wait_until='domcontentloaded', timeout=60000)
        frame = wait_app(page)
        page.wait_for_timeout(1200)
        ready_t = time.time() - t0
        for nav in ['Home', 'Intent Alignments', 'Test Check', 'Bug Check']:
            frame.get_by_role('button', name=nav).click()
            page.wait_for_timeout(2600)
        save_video(page, ctx, 'clip_18_tour.webm', ready_t)

        # Scene 19: MindMerge Challenge (90-second Challenge)
        ctx = make_ctx(p)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        t0 = time.time()
        page.goto(APP_BASE, wait_until='domcontentloaded', timeout=60000)
        frame = wait_app(page)
        frame.get_by_role('button', name='MindMerge Challenge').click()
        page.wait_for_timeout(2200)
        ready_t = time.time() - t0
        try:
            btn = frame.locator('button:has-text("Try MindMerge Challenge"), button:has-text("Continue MindMerge Challenge"), button:has-text("Start MindMerge Challenge")').first
            if btn.is_visible(timeout=4000):
                btn.click()
                page.wait_for_timeout(4500)
        except Exception:
            pass
        smooth_scroll(page, frame, 320, 5)
        page.wait_for_timeout(2500)
        save_video(page, ctx, 'clip_19_challenge.webm', ready_t)

    (OUT / 'live_manifest.json').write_text(json.dumps(MANIFEST, indent=2), encoding='utf-8')
    print('WROTE live_manifest.json', flush=True)


if __name__ == '__main__':
    run()
