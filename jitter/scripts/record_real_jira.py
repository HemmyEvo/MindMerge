import pathlib
import time
from playwright.sync_api import sync_playwright

OUT = pathlib.Path(r'C:\Users\USER\Desktop\Symmetry\symmetry-for-jira\jitter\real_demo\clips')
OUT.mkdir(parents=True, exist_ok=True)
PROFILE_1 = pathlib.Path(r'C:\Users\USER\.gemini\antigravity-cli\brain\ff5cb16f-99e4-4b99-bd38-d6f01ff3cb4a\scratch\edge-profile')
PROFILE_2 = pathlib.Path(r'C:\Users\USER\.gemini\antigravity-cli\brain\ff5cb16f-99e4-4b99-bd38-d6f01ff3cb4a\scratch\edge-profile-2')

APP_BASE = 'https://one-atlas-gxef.atlassian.net/jira/apps/1821caa6-467f-4397-a4e2-eb9147c1c451/c1f34870-5ce0-4062-8582-0f0d880fe65b'
ISSUE_URL = 'https://one-atlas-gxef.atlassian.net/browse/PLAT-33512'


def wait_for_frame(page, timeout_sec=60):
    try:
        cookie_btn = page.get_by_role('button', name='Accept all')
        if cookie_btn.is_visible(timeout=2000):
            cookie_btn.click()
            time.sleep(0.5)
    except Exception:
        pass
    frame = page.frame_locator('iframe').first
    frame.get_by_role('button', name='Home').wait_for(state='visible', timeout=timeout_sec * 1000)
    return frame


def smooth_scroll_frame(frame, total_px=650, steps=18, delay=0.08):
    step = total_px / steps
    for _ in range(steps):
        try:
            frame.locator('body').evaluate(f'window.scrollBy({{top: {step}, behavior: "instant"}})')
        except Exception:
            break
        time.sleep(delay)


def smooth_scroll_page(page, total_px=650, steps=18, delay=0.08):
    step = total_px / steps
    for _ in range(steps):
        page.evaluate(f'window.scrollBy({{top: {step}, behavior: "instant"}})')
        time.sleep(delay)


def save_video(page, ctx, target_name):
    vp = pathlib.Path(page.video.path())
    ctx.close()
    target = OUT / f'{target_name}.webm'
    if target.exists():
        target.unlink()
    vp.rename(target)
    print(f'Saved {target.name}', flush=True)


def launch_rec(p, profile_dir):
    return p.chromium.launch_persistent_context(
        str(profile_dir),
        channel='msedge',
        headless=False,
        viewport={'width': 1920, 'height': 1080},
        record_video_dir=str(OUT),
        record_video_size={'width': 1920, 'height': 1080},
        ignore_default_args=['--enable-automation'],
        args=['--disable-blink-features=AutomationControlled'],
    )


def main():
    with sync_playwright() as p:
        # 1) Home + Intent Alignments + Story Details Modal + Story Check
        ctx = launch_rec(p, PROFILE_1)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(f'{APP_BASE}/home')
        frame = wait_for_frame(page)
        time.sleep(2.5)
        smooth_scroll_frame(frame, 420, steps=15)
        time.sleep(1.5)
        smooth_scroll_frame(frame, -420, steps=10, delay=0.05)

        frame.get_by_role('button', name='Intent Alignments').click()
        time.sleep(3.5)
        smooth_scroll_frame(frame, 360, steps=14)
        time.sleep(1.2)
        smooth_scroll_frame(frame, -360, steps=10, delay=0.05)

        try:
            frame.get_by_placeholder('Key or title...').fill('PLAT-33512')
            time.sleep(1.5)
            frame.get_by_role('button', name='View details of PLAT-33512').click()
            time.sleep(2.8)
            frame.get_by_role('button', name='Close').click()
            time.sleep(1.0)
        except Exception as e:
            print('Details modal note:', e, flush=True)

        frame.get_by_role('button', name='Story Check').click()
        time.sleep(2.5)
        try:
            cb = frame.locator('input[role="combobox"]').first
            cb.click()
            cb.fill('PLAT-33512')
            time.sleep(2.0)
            frame.locator('[role="option"]').first.click()
            time.sleep(3.0)
            smooth_scroll_frame(frame, 420, steps=14)
            time.sleep(1.5)
        except Exception as e:
            print('Story Check note:', e, flush=True)
        save_video(page, ctx, 'clip_03_home_alignments_details')

        # 2) Real Round & Two-Account Private Answering + Reveal + Agreed Examples + Issue Panel
        # Record Profile 1 on PLAT-33512 round page
        ctx = launch_rec(p, PROFILE_1)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(f'{APP_BASE}/round/PLAT-33512')
        frame = wait_for_frame(page)
        time.sleep(3.0)
        try:
            btn = frame.get_by_role('button', name='View agreed examples')
            if btn.is_visible(timeout=2000):
                btn.click()
                time.sleep(3.5)
                smooth_scroll_frame(frame, 350, steps=12)
                time.sleep(1.5)
                frame.get_by_role('button', name='Close').click()
                time.sleep(1.0)
        except Exception:
            smooth_scroll_frame(frame, 550, steps=16)
            time.sleep(2.0)
        save_video(page, ctx, 'clip_04_pm_round_view')

        # Record Profile 2 viewing the app (second account)
        ctx = launch_rec(p, PROFILE_2)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(f'{APP_BASE}/round/PLAT-33512')
        frame = wait_for_frame(page)
        time.sleep(3.0)
        smooth_scroll_frame(frame, 400, steps=14)
        time.sleep(2.5)
        save_video(page, ctx, 'clip_04b_second_account_view')

        # 3) Real Jira Issue Page + MindMerge Issue Panel
        ctx = launch_rec(p, PROFILE_1)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(ISSUE_URL)
        time.sleep(5.0)
        smooth_scroll_page(page, 650, steps=20)
        time.sleep(3.5)
        save_video(page, ctx, 'clip_05_jira_issue_panel')

        # 4) Test Check & Bug Check
        ctx = launch_rec(p, PROFILE_1)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(f'{APP_BASE}/test-check')
        frame = wait_for_frame(page)
        time.sleep(3.0)
        try:
            sel = frame.locator('select').first
            opts = sel.locator('option').all_inner_texts()
            if len(opts) > 1:
                sel.select_option(index=1)
                time.sleep(3.5)
                smooth_scroll_frame(frame, 520, steps=16)
                time.sleep(2.0)
        except Exception as e:
            print('Test Check note:', e, flush=True)

        frame.get_by_role('button', name='Bug Check').click()
        time.sleep(2.5)
        try:
            cb = frame.locator('input[role="combobox"]').first
            cb.click()
            time.sleep(2.0)
            frame.locator('[role="option"]').first.click()
            time.sleep(3.0)
            smooth_scroll_frame(frame, 450, steps=14)
            time.sleep(1.5)
        except Exception as e:
            print('Bug Check note:', e, flush=True)
        save_video(page, ctx, 'clip_06_test_and_bug_check')

        # 5) Rovo Agent, MCP Tools & Settings
        ctx = launch_rec(p, PROFILE_1)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(f'{APP_BASE}/home')
        frame = wait_for_frame(page)
        time.sleep(1.5)
        frame.get_by_role('button', name='Rovo agent').click()
        time.sleep(3.0)
        smooth_scroll_frame(frame, 520, steps=16)
        time.sleep(1.5)
        frame.get_by_role('button', name='MCP tools').click()
        time.sleep(3.0)
        smooth_scroll_frame(frame, 520, steps=16)
        time.sleep(1.5)
        frame.get_by_role('button', name='Settings').click()
        time.sleep(2.5)
        smooth_scroll_frame(frame, 850, steps=22)
        time.sleep(1.5)
        save_video(page, ctx, 'clip_07_rovo_mcp_settings')

        # 6) MindMerge Challenge (60-second sandbox for judges)
        ctx = launch_rec(p, PROFILE_1)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(f'{APP_BASE}/home')
        frame = wait_for_frame(page)
        time.sleep(1.5)
        frame.get_by_role('button', name='MindMerge Challenge').click()
        time.sleep(3.5)
        try:
            start_btn = frame.get_by_role('button', name='Start challenge')
            if start_btn.is_visible(timeout=2000):
                start_btn.click()
                time.sleep(2.5)
        except Exception:
            pass
        smooth_scroll_frame(frame, 520, steps=16)
        time.sleep(2.5)
        save_video(page, ctx, 'clip_08_challenge')


if __name__ == '__main__':
    main()
