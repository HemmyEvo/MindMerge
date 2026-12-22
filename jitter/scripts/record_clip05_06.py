import pathlib
from playwright.sync_api import sync_playwright

SCRATCH = pathlib.Path(r'C:\Users\USER\.gemini\antigravity-cli\brain\ff5cb16f-99e4-4b99-bd38-0f0d880fe65b\scratch')
PROFILE_1 = str(SCRATCH / 'edge-profile')
OUT = pathlib.Path(r'C:\Users\USER\Desktop\Symmetry\symmetry-for-jira\jitter\real_demo\clips')
APP_BASE = 'https://one-atlas-gxef.atlassian.net/jira/apps/1821caa6-467f-4397-a4e2-eb9147c1c451/c1f34870-5ce0-4062-8582-0f0d880fe65b'
ROUND_URL = f'{APP_BASE}/round/PLAT-33512'
ISSUE_URL = 'https://one-atlas-gxef.atlassian.net/browse/PLAT-33512'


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


def smooth_scroll(page, frame=None, total_px=450, steps=7):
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


def save_video(page, ctx, filename):
    vp = pathlib.Path(page.video.path())
    ctx.close()
    t = OUT / filename
    if t.exists():
        t.unlink()
    vp.rename(t)
    print('SAVED:', t.name, flush=True)


with sync_playwright() as p:
    # CLIP 05: Reveal -> Merge -> Save decisions & draft examples -> Approve -> Jira Issue Panel
    ctx = make_ctx(p)
    page = ctx.pages[0] if ctx.pages else ctx.new_page()
    page.goto(ROUND_URL, wait_until='domcontentloaded', timeout=60000)
    frame = page.frame_locator('iframe').first
    frame.get_by_role('button', name='Home').wait_for(state='visible', timeout=45000)
    page.wait_for_timeout(2500)

    # Show Reveal tab briefly
    try:
        rev_tab = frame.get_by_role('button', name='Reveal', exact=True)
        if rev_tab.is_visible(timeout=2000):
            rev_tab.click()
            page.wait_for_timeout(2500)
            smooth_scroll(page, frame, 260, 4)
        merge_tab = frame.get_by_role('button', name='Merge', exact=True)
        if merge_tab.is_visible(timeout=2000):
            merge_tab.click()
            page.wait_for_timeout(1500)
    except Exception:
        pass

    # Pick PM/Dev decisions on the 3 questions (radios 0, 3, 6)
    radios = frame.locator('input[type="radio"]')
    rc = radios.count()
    print('Merge radios:', rc, flush=True)
    for idx in [0, 3, 6]:
        if idx < rc:
            radios.nth(idx).check(force=True)
            page.wait_for_timeout(450)

    save_btn = frame.get_by_role('button', name='Save decisions and draft examples')
    if save_btn.is_visible(timeout=3000):
        save_btn.click()
        print('Clicked Save decisions and draft examples', flush=True)

    # Wait for Approve and save to Jira to become enabled
    app_ex_btn = frame.get_by_role('button', name='Approve and save to Jira')
    for _ in range(30):
        if app_ex_btn.is_enabled():
            break
        page.wait_for_timeout(1000)
    smooth_scroll(page, frame, 380, 6)
    if app_ex_btn.is_enabled():
        app_ex_btn.click()
        page.wait_for_timeout(1500)
        confirm_btn = frame.get_by_role('button', name='Approve', exact=True)
        if confirm_btn.is_visible(timeout=3000):
            confirm_btn.click()
            page.wait_for_timeout(4500)
            print('Approved and saved examples to Jira!', flush=True)

    # Real Jira Issue Panel
    page.goto(ISSUE_URL, wait_until='domcontentloaded', timeout=60000)
    page.wait_for_timeout(5500)
    smooth_scroll(page, None, 680, 9)
    page.wait_for_timeout(3000)
    save_video(page, ctx, 'clip_05_jira_issue_panel.webm')

    # CLIP 06: Test Check & Bug Check
    ctx = make_ctx(p)
    page = ctx.pages[0] if ctx.pages else ctx.new_page()
    page.goto(APP_BASE, wait_until='domcontentloaded', timeout=60000)
    frame = page.frame_locator('iframe').first
    frame.get_by_role('button', name='Home').wait_for(state='visible', timeout=45000)
    frame.get_by_role('button', name='Test Check').click()
    page.wait_for_timeout(3500)
    try:
        plat_btn = frame.locator('button:has-text("PLAT-33512"), tr:has-text("PLAT-33512")').first
        if plat_btn.is_visible(timeout=3500):
            plat_btn.click()
            page.wait_for_timeout(2000)
        ta = frame.locator('textarea').first
        if ta.is_visible(timeout=2500):
            ta.fill("test('slow bank timeout shows pending and blocks duplicate charge', async () => {\n  const res = await checkout({ bankDelayMs: 9000 });\n  expect(res.status).toBe('PENDING');\n  expect(res.chargesCount).toBe(1);\n});")
            page.wait_for_timeout(800)
            sub = frame.get_by_role('button', name='Submit')
            if sub.is_visible(timeout=2000):
                sub.click()
                page.wait_for_timeout(4500)
    except Exception as e:
        print('Test Check note:', e, flush=True)
    smooth_scroll(page, frame, 300, 5)
    frame.get_by_role('button', name='Bug Check').click()
    page.wait_for_timeout(3500)
    smooth_scroll(page, frame, 320, 5)
    save_video(page, ctx, 'clip_06_test_and_bug_check.webm')
