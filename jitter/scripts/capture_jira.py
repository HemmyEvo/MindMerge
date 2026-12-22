import pathlib
import time
from playwright.sync_api import sync_playwright

OUT_DIR = pathlib.Path(r'C:\Users\USER\Desktop\Symmetry\symmetry-for-jira\jitter\screenshot pages')
OUT_DIR.mkdir(parents=True, exist_ok=True)
PROFILE_DIR = pathlib.Path(r'C:\Users\USER\.gemini\antigravity-cli\brain\ff5cb16f-99e4-4b99-bd38-d6f01ff3cb4a\scratch\edge-profile')
PROFILE_DIR.mkdir(parents=True, exist_ok=True)

APP_BASE = 'https://one-atlas-gxef.atlassian.net/jira/apps/1821caa6-467f-4397-a4e2-eb9147c1c451/c1f34870-5ce0-4062-8582-0f0d880fe65b'


def find_app_frame(page):
    for f in page.frames:
        if f != page.main_frame and ('forge' in f.url or 'atl-paas' in f.url or 'cdn' in f.url or 'localhost' in f.url):
            return f
    return page.frames[1] if len(page.frames) > 1 else None


def wait_for_app(page, timeout_sec=180):
    deadline = time.time() + timeout_sec
    while time.time() < deadline:
        if 'one-atlas-gxef.atlassian.net/jira/apps/' in page.url:
            frame = find_app_frame(page)
            if frame:
                try:
                    if frame.locator('body').inner_text(timeout=1000).strip():
                        return frame
                except Exception:
                    pass
        time.sleep(1.5)
    raise TimeoutError('Timed out waiting for Jira login and MindMerge app to load.')


def main():
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(PROFILE_DIR),
            channel='msedge',
            headless=False,
            viewport={'width': 1920, 'height': 1080},
        )
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(f'{APP_BASE}/home')
        print('Waiting for login & MindMerge app (up to 5 minutes)...', flush=True)
        frame = wait_for_app(page, timeout_sec=300)
        time.sleep(2.0)

        # Ensure Light mode if currently dark
        try:
            mode = frame.evaluate('document.documentElement.getAttribute("data-color-mode")')
            if mode == 'dark':
                frame.get_by_role('button', name='Settings').click()
                time.sleep(1.0)
                frame.get_by_role('button', name='Light').click()
                time.sleep(1.0)
                frame.get_by_role('button', name='Home').click()
                time.sleep(1.5)
        except Exception as e:
            print('Theme check note:', e, flush=True)

        # 01 Home
        page.screenshot(path=str(OUT_DIR / '01-home.png'))
        print('Saved 01-home.png', flush=True)

        # 02 Stories to align (Intent Alignments)
        frame.get_by_role('button', name='Intent Alignments').click()
        time.sleep(3.5)
        page.screenshot(path=str(OUT_DIR / '02-stories-to-align.png'))
        print('Saved 02-stories-to-align.png', flush=True)

        # 03 Story Details Modal for PLAT-33512 (search first so it is on top)
        try:
            search = frame.get_by_placeholder('Key or title...')
            search.fill('PLAT-33512')
            time.sleep(1.0)
            frame.get_by_role('button', name='View details of PLAT-33512').click()
            time.sleep(1.0)
            page.screenshot(path=str(OUT_DIR / '03-story-details-modal.png'))
            print('Saved 03-story-details-modal.png', flush=True)
            frame.get_by_role('button', name='Close').click()
            time.sleep(0.5)
        except Exception as e:
            print('PLAT-33512 details note:', e, flush=True)

        # 13 Connections
        try:
            frame.get_by_role('button', name='Rovo agent').click()
            time.sleep(1.5)
            page.screenshot(path=str(OUT_DIR / '13-connections-mcp-rovo.png'))
            print('Saved 13-connections-mcp-rovo.png', flush=True)
        except Exception as e:
            print('Connections note:', e, flush=True)

        # 14 MindMerge Challenge
        try:
            frame.get_by_role('button', name='MindMerge Challenge').click()
            time.sleep(1.5)
            page.screenshot(path=str(OUT_DIR / '14-mindmerge-challenge.png'))
            print('Saved 14-mindmerge-challenge.png', flush=True)
        except Exception as e:
            print('Challenge note:', e, flush=True)

        # 15 Settings
        try:
            frame.get_by_role('button', name='Settings').click()
            time.sleep(1.5)
            page.screenshot(path=str(OUT_DIR / '15-settings.png'))
            print('Saved 15-settings.png', flush=True)
        except Exception as e:
            print('Settings note:', e, flush=True)

        ctx.close()
    print('PHASE_1_DONE', flush=True)


if __name__ == '__main__':
    main()
