import pathlib
import time
from playwright.sync_api import sync_playwright

PROFILE_1 = pathlib.Path(r'C:\Users\USER\.gemini\antigravity-cli\brain\ff5cb16f-99e4-4b99-bd38-d6f01ff3cb4a\scratch\edge-profile')
PROFILE_2 = pathlib.Path(r'C:\Users\USER\.gemini\antigravity-cli\brain\ff5cb16f-99e4-4b99-bd38-d6f01ff3cb4a\scratch\edge-profile-2')
PROFILE_1.mkdir(parents=True, exist_ok=True)
PROFILE_2.mkdir(parents=True, exist_ok=True)

APP_HOME = 'https://one-atlas-gxef.atlassian.net/jira/apps/1821caa6-467f-4397-a4e2-eb9147c1c451/c1f34870-5ce0-4062-8582-0f0d880fe65b/home'


def find_app_frame(page):
    for f in page.frames:
        if f != page.main_frame and ('forge' in f.url or 'atl-paas' in f.url or 'cdn' in f.url or 'localhost' in f.url):
            return f
    return page.frames[1] if len(page.frames) > 1 else None


def is_ready(page):
    if 'one-atlas-gxef.atlassian.net/jira/apps/' not in page.url:
        return False
    frame = find_app_frame(page)
    if not frame:
        return False
    try:
        return bool(frame.locator('body').inner_text(timeout=800).strip())
    except Exception:
        return False


def main():
    with sync_playwright() as p:
        ctx1 = p.chromium.launch_persistent_context(
            str(PROFILE_1),
            channel='msedge',
            headless=False,
            viewport={'width': 1280, 'height': 800},
            ignore_default_args=['--enable-automation'],
            args=['--disable-blink-features=AutomationControlled'],
        )
        ctx2 = p.chromium.launch_persistent_context(
            str(PROFILE_2),
            channel='msedge',
            headless=False,
            viewport={'width': 1280, 'height': 800},
            ignore_default_args=['--enable-automation'],
            args=['--disable-blink-features=AutomationControlled'],
        )
        p1 = ctx1.pages[0] if ctx1.pages else ctx1.new_page()
        p2 = ctx2.pages[0] if ctx2.pages else ctx2.new_page()
        p1.goto(APP_HOME)
        p2.goto(APP_HOME)
        print('Opened Account 1 (PM) and Account 2 (Dev/QA) Edge windows. Waiting for both to load MindMerge...', flush=True)

        deadline = time.time() + 600
        ready1 = ready2 = False
        while time.time() < deadline:
            if not ready1 and is_ready(p1):
                ready1 = True
                print('Account 1 (PM) is logged in and MindMerge loaded!', flush=True)
            if not ready2 and is_ready(p2):
                ready2 = True
                print('Account 2 (Dev/QA) is logged in and MindMerge loaded!', flush=True)
            if ready1 and ready2:
                time.sleep(2.0)
                break
            time.sleep(1.5)

        ctx1.close()
        ctx2.close()
        if not (ready1 and ready2):
            raise TimeoutError(f'Timed out waiting for login: ready1={ready1}, ready2={ready2}')
        print('Both profiles authenticated and saved!', flush=True)


if __name__ == '__main__':
    main()
