import os
import pathlib
import time
from playwright.sync_api import sync_playwright

SCRATCH = pathlib.Path(r'C:\Users\USER\.gemini\antigravity-cli\brain\ff5cb16f-99e4-4b99-bd38-0f0d880fe65b\scratch')
PROFILE_1 = str(SCRATCH / 'edge-profile')
PROFILE_2 = str(SCRATCH / 'edge-profile-2')
OUT = pathlib.Path(r'C:\Users\USER\Desktop\Symmetry\symmetry-for-jira\jitter\real_demo\clips')
OUT.mkdir(parents=True, exist_ok=True)

APP_BASE = 'https://one-atlas-gxef.atlassian.net/jira/apps/1821caa6-467f-4397-a4e2-eb9147c1c451/c1f34870-5ce0-4062-8582-0f0d880fe65b'
ISSUE_URL = 'https://one-atlas-gxef.atlassian.net/browse/PLAT-33512'


def launch_ctx(profile_dir):
    return sync_playwright().start()


def make_ctx(p, profile_dir):
    return p.chromium.launch_persistent_context(
        profile_dir,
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
        if btn.is_visible(timeout=2500):
            btn.click()
            page.wait_for_timeout(500)
    except Exception:
        pass


def smooth_scroll(page, frame=None, total_px=450, steps=8):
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
    video_path = pathlib.Path(page.video.path())
    ctx.close()
    target = OUT / filename
    if target.exists():
        target.unlink()
    video_path.rename(target)
    print(f'SAVED: {target.name}', flush=True)


def wait_app(page, timeout=60000):
    dismiss_cookies(page)
    frame = page.frame_locator('iframe').first
    frame.get_by_role('button', name='Home').wait_for(state='visible', timeout=timeout)
    return frame


def select_choice_answers(frame, page, choices=('A', 'A', 'A')):
    # Each question renders radio buttons or clickable choice cards A, B, C, D
    radios = frame.locator('input[type="radio"]')
    r_count = radios.count()
    print(f'Found {r_count} radio options', flush=True)
    if r_count >= 12:
        # 4 choices per question (0..3, 4..7, 8..11)
        idx_map = {'A': 0, 'B': 1, 'C': 2, 'D': 3}
        for q_idx, ch in enumerate(choices):
            target_i = q_idx * 4 + idx_map.get(ch, 0)
            if target_i < r_count:
                radios.nth(target_i).check(force=True)
                page.wait_for_timeout(450)
        return
    # Fallback: click choice letter labels or fill textareas
    textareas = frame.locator('textarea')
    for i in range(textareas.count()):
        ta = textareas.nth(i)
        if ta.is_visible():
            ta.fill('Show payment as Pending while waiting on the bank webhook; never charge twice.')
            page.wait_for_timeout(400)


def run():
    round_url = f'{APP_BASE}/round/PLAT-33512'

    with sync_playwright() as p:
        # 1. CLIP 03: reuse if already recorded cleanly
        if not (OUT / 'clip_03_home_alignments_details.webm').exists():
            ctx = make_ctx(p, PROFILE_1)
            page = ctx.pages[0] if ctx.pages else ctx.new_page()
            page.goto(APP_BASE, wait_until='domcontentloaded', timeout=60000)
            frame = wait_app(page)
            page.wait_for_timeout(2500)
            smooth_scroll(page, frame, 260, 5)
            page.mouse.wheel(0, -260)

            frame.get_by_role('button', name='Intent Alignments').click()
            for _ in range(25):
                if 'PLAT-33512' in frame.locator('body').inner_text():
                    break
                page.wait_for_timeout(1000)
            page.wait_for_timeout(1200)

            search_box = frame.get_by_placeholder('Search')
            if search_box.count() > 0:
                search_box.first.fill('PLAT-33512')
                page.wait_for_timeout(1500)

            plat_row = frame.locator('tr', has_text='PLAT-33512').first
            details_btn = plat_row.get_by_role('button', name='Details')
            if details_btn.is_visible():
                details_btn.click()
                page.wait_for_timeout(2800)
                close_btn = frame.get_by_role('button', name='Close')
                if close_btn.count() > 0 and close_btn.first.is_visible():
                    close_btn.first.click()
                else:
                    page.keyboard.press('Escape')
                page.wait_for_timeout(800)

            frame.get_by_role('button', name='Story Check').click()
            page.wait_for_timeout(2800)
            smooth_scroll(page, frame, 320, 6)

            frame.get_by_role('button', name='Intent Alignments').click()
            for _ in range(20):
                if 'PLAT-33512' in frame.locator('body').inner_text():
                    break
                page.wait_for_timeout(1000)
            if search_box.count() > 0:
                search_box.first.fill('PLAT-33512')
                page.wait_for_timeout(1500)

            plat_row = frame.locator('tr', has_text='PLAT-33512').first
            start_btn = plat_row.get_by_role('button', name='Start alignment')
            if start_btn.is_visible():
                start_btn.click()
            else:
                plat_row.locator('button:has-text("Open"), button:has-text("Resume"), a:has-text("PLAT-33512")').first.click()

            page.wait_for_timeout(3500)
            smooth_scroll(page, frame, 260, 5)
            start_round_btn = frame.get_by_role('button', name='Start intent alignment')
            if start_round_btn.is_visible(timeout=5000):
                start_round_btn.click()
                for _ in range(30):
                    if '/round/' in page.url:
                        break
                    page.wait_for_timeout(1000)
            page.wait_for_timeout(3000)
            round_url = page.url
            print('ROUND_URL:', round_url, flush=True)
            save_video(page, ctx, 'clip_03_home_alignments_details.webm')

        # 2. CLIP 04: PM Question Review -> Invite Account 2 -> Approve & open round -> PM Private Answer
        ctx = make_ctx(p, PROFILE_1)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(round_url, wait_until='domcontentloaded', timeout=60000)
        frame = wait_app(page)
        page.wait_for_timeout(3000)
        smooth_scroll(page, frame, 420, 6)

        # Click "Invite players" button if visible
        try:
            inv_open_btn = frame.get_by_role('button', name='Invite players', exact=True)
            if inv_open_btn.is_visible(timeout=4000):
                inv_open_btn.click()
                page.wait_for_timeout(1500)
                add_inp = frame.get_by_placeholder('Search for a person')
                add_inp.click()
                add_inp.fill('Atilola')
                page.wait_for_timeout(2800)
                # Click the matching user option in search results
                opt = frame.get_by_text('Atilola Emmanuel Oluwatoba', exact=True).first
                if opt.is_visible(timeout=4000):
                    opt.click()
                    page.wait_for_timeout(700)
                # Select role Developer in the Role <select>
                try:
                    role_sel = frame.locator('select').nth(1)
                    if role_sel.is_visible(timeout=2000):
                        role_sel.select_option(label='Developer')
                        page.wait_for_timeout(500)
                except Exception as re_err:
                    print('Role select note:', re_err, flush=True)
                inv_btn = frame.get_by_role('button', name='Invite player', exact=True)
                if inv_btn.is_visible(timeout=2000) and inv_btn.is_enabled():
                    inv_btn.click()
                    page.wait_for_timeout(2500)
                    print('Invited Account 2!', flush=True)
                close_btn = frame.get_by_role('button', name='Close', exact=True).first
                if close_btn.is_visible(timeout=1500):
                    close_btn.click()
                    page.wait_for_timeout(800)
        except Exception as e:
            print('Invite step note:', e, flush=True)

        # Click "Approve and open round"
        try:
            app_btn = frame.get_by_role('button', name='Approve and open round')
            if app_btn.is_visible(timeout=4000):
                app_btn.click()
                page.wait_for_timeout(4500)
                print('Approved and opened round!', flush=True)
        except Exception as e:
            print('Approve round note:', e, flush=True)

        # PM submits private choices (A, A, A)
        try:
            frame.locator('input[type="radio"]').first.wait_for(state='attached', timeout=20000)
            select_choice_answers(frame, page, ('A', 'A', 'A'))
            sub_btn = frame.locator('button:has-text("Submit")').first
            if sub_btn.is_visible(timeout=3000):
                sub_btn.click()
                page.wait_for_timeout(3500)
                print('PM submitted private answers!', flush=True)
        except Exception as e:
            print('PM answer note:', e, flush=True)

        smooth_scroll(page, frame, 260, 5)
        save_video(page, ctx, 'clip_04_pm_round_view.webm')

        # 3. CLIP 04b: Account 2 auto-accepts invite via ?invite=accept and submits contrasting choices (B, C, B)
        ctx = make_ctx(p, PROFILE_2)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        accept_url = round_url + ('&' if '?' in round_url else '?') + 'invite=accept'
        page.goto(accept_url, wait_until='domcontentloaded', timeout=60000)
        frame = wait_app(page)
        page.wait_for_timeout(4000)

        try:
            acc_btn = frame.locator('button:has-text("Accept")').first
            if acc_btn.is_visible(timeout=2500):
                acc_btn.click()
                page.wait_for_timeout(3000)
        except Exception:
            pass

        try:
            frame.locator('input[type="radio"]').first.wait_for(state='attached', timeout=20000)
            select_choice_answers(frame, page, ('B', 'C', 'B'))
            sub_btn = frame.locator('button:has-text("Submit")').first
            if sub_btn.is_visible(timeout=3000):
                sub_btn.click()
                page.wait_for_timeout(3500)
                print('Account 2 submitted private answers!', flush=True)
        except Exception as e:
            print('Account 2 answer note:', e, flush=True)

        smooth_scroll(page, frame, 280, 5)
        save_video(page, ctx, 'clip_04b_second_account_view.webm')

        # 4. CLIP 05: PM Reveal -> Resolve & Merge -> Approve & Save to Jira -> Real Jira Issue Panel
        ctx = make_ctx(p, PROFILE_1)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(round_url, wait_until='domcontentloaded', timeout=60000)
        frame = wait_app(page)
        page.wait_for_timeout(3500)

        # Close/Reveal if not already revealed
        try:
            rev_btn = frame.locator('button:has-text("Reveal"), button:has-text("Close round")').first
            if rev_btn.is_visible(timeout=3000):
                rev_btn.click()
                page.wait_for_timeout(4500)
        except Exception:
            pass

        smooth_scroll(page, frame, 380, 6)

        # Resolve / Merge
        try:
            res_btn = frame.get_by_role('button', name='Resolve')
            if res_btn.is_visible(timeout=3000):
                res_btn.click()
                page.wait_for_timeout(5000)
        except Exception:
            pass

        # Approve and save to Jira
        try:
            app_ex_btn = frame.get_by_role('button', name='Approve and save to Jira')
            if app_ex_btn.is_visible(timeout=4000):
                app_ex_btn.click()
                page.wait_for_timeout(1500)
                confirm_btn = frame.get_by_role('button', name='Approve')
                if confirm_btn.is_visible(timeout=3000):
                    confirm_btn.click()
                    page.wait_for_timeout(4000)
                    print('Approved and saved v1 to Jira!', flush=True)
        except Exception as e:
            print('Approve examples note:', e, flush=True)

        # Open real Jira Issue Panel on PLAT-33512
        page.goto(ISSUE_URL, wait_until='domcontentloaded', timeout=60000)
        page.wait_for_timeout(5500)
        dismiss_cookies(page)
        smooth_scroll(page, None, 650, 9)
        page.wait_for_timeout(3000)
        save_video(page, ctx, 'clip_05_jira_issue_panel.webm')

        # 5. CLIP 06: Test Check & Bug Check
        ctx = make_ctx(p, PROFILE_1)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(APP_BASE, wait_until='domcontentloaded', timeout=60000)
        frame = wait_app(page)
        frame.get_by_role('button', name='Test Check').click()
        page.wait_for_timeout(3500)
        try:
            plat_btn = frame.locator('button:has-text("PLAT-33512"), tr:has-text("PLAT-33512")').first
            if plat_btn.is_visible(timeout=3000):
                plat_btn.click()
                page.wait_for_timeout(2000)
            ta = frame.locator('textarea').first
            if ta.is_visible(timeout=2000):
                ta.fill("test('slow bank timeout shows pending and blocks duplicate charge', async () => {\n  const res = await checkout({ bankDelayMs: 9000 });\n  expect(res.status).toBe('PENDING');\n  expect(res.chargesCount).toBe(1);\n});")
                page.wait_for_timeout(800)
                sub = frame.get_by_role('button', name='Submit')
                if sub.is_visible(timeout=2000):
                    sub.click()
                    page.wait_for_timeout(5000)
        except Exception as e:
            print('Test Check note:', e, flush=True)
        smooth_scroll(page, frame, 320, 6)

        frame.get_by_role('button', name='Bug Check').click()
        page.wait_for_timeout(4000)
        smooth_scroll(page, frame, 350, 6)
        save_video(page, ctx, 'clip_06_test_and_bug_check.webm')

        # 6. CLIP 07: Rovo agent, MCP tools, Settings (reuse if already recorded)
        if not (OUT / 'clip_07_rovo_mcp_settings.webm').exists():
            ctx = make_ctx(p, PROFILE_1)
            page = ctx.pages[0] if ctx.pages else ctx.new_page()
            page.goto(APP_BASE, wait_until='domcontentloaded', timeout=60000)
            frame = wait_app(page)

            for nav_name in ['Rovo agent', 'MCP tools', 'Settings']:
                frame.get_by_role('button', name=nav_name).click()
                page.wait_for_timeout(3500)
                smooth_scroll(page, frame, 360, 6)
            save_video(page, ctx, 'clip_07_rovo_mcp_settings.webm')

        # 7. CLIP 08: MindMerge Challenge (reuse if already recorded)
        if not (OUT / 'clip_08_challenge.webm').exists():
            ctx = make_ctx(p, PROFILE_1)
            page = ctx.pages[0] if ctx.pages else ctx.new_page()
            page.goto(APP_BASE, wait_until='domcontentloaded', timeout=60000)
            frame = wait_app(page)
            frame.get_by_role('button', name='MindMerge Challenge').click()
            page.wait_for_timeout(3000)
            try:
                btn = frame.locator('button:has-text("Try MindMerge Challenge"), button:has-text("Continue MindMerge Challenge")').first
                if btn.is_visible(timeout=4000):
                    btn.click()
                    page.wait_for_timeout(4500)
            except Exception:
                pass
            smooth_scroll(page, frame, 380, 7)
            page.wait_for_timeout(2500)
            save_video(page, ctx, 'clip_08_challenge.webm')


if __name__ == '__main__':
    run()
