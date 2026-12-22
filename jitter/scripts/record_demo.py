"""
Record the live MindMerge footage for the demo video, with Playwright video recording on.

Run on your own computer (Windows, Edge installed):
    pip install playwright
    python -m playwright install msedge
    python jitter/scripts/record_demo.py

What it does
- Opens Edge with a saved profile, so you sign in to Jira (Google sign-in is fine) once.
- Records every page to jitter/real_demo/clips/*.webm at 1920x1080.
- Walks the LIVE scenes of the v10 shot list (video-shot-list-final.md) with slow,
  smooth moves and pauses, and writes scene start times to scene_markers.txt so you
  can cut each scene quickly in the editor.
- If a step can't be automated (the app changed, or data isn't there), it pauses and
  asks you to do that step by hand. Recording keeps running; press Enter to go on.

Before you run it
- Production has been redeployed and the app is installed on this site.
- PLAT-33512 has a finished alignment (for the Reveal and Merge) and a Test Check result.
- Terminal scenes (agent over MCP) are recorded separately with a screen recorder.
"""
import os
import pathlib
import time

from playwright.sync_api import sync_playwright

SITE = 'https://one-atlas-gxef.atlassian.net'
APP_BASE = f'{SITE}/jira/apps/1821caa6-467f-4397-a4e2-eb9147c1c451/c1f34870-5ce0-4062-8582-0f0d880fe65b'
STORY = 'PLAT-33512'

ROOT = pathlib.Path(__file__).resolve().parents[1]          # jitter/
OUT = ROOT / 'real_demo' / 'clips'
OUT.mkdir(parents=True, exist_ok=True)
# Use your everyday browser profile, where you are already signed in to Jira:
#   $env:MM_USE_MY_PROFILE = "1"   (close ALL Edge windows first)
# Optional: $env:MM_CHANNEL = "chrome" to use Google Chrome instead of Edge.
CHANNEL = os.environ.get('MM_CHANNEL', 'msedge')
LOCAL = pathlib.Path(os.environ.get('LOCALAPPDATA', str(pathlib.Path.home())))
if os.environ.get('MM_USE_MY_PROFILE') == '1':
    PROFILE = LOCAL / ('Google/Chrome/User Data' if CHANNEL == 'chrome' else 'Microsoft/Edge/User Data')
else:
    PROFILE = LOCAL / 'mindmerge-demo-profile'
MARKERS = OUT / 'scene_markers.txt'

T0 = None


def mark(name):
    t = time.time() - T0
    line = f'{int(t // 60)}:{t % 60:05.2f}  {name}'
    print(line, flush=True)
    with open(MARKERS, 'a', encoding='utf-8') as f:
        f.write(line + '\n')


def pause(sec):
    time.sleep(sec)


def app_frame(page):
    for f in page.frames:
        if f != page.main_frame and ('cdn.prod.atlassian-dev.net' in f.url or 'forge' in f.url):
            return f
    return None


def wait_app(page, timeout=300):
    end = time.time() + timeout
    while time.time() < end:
        f = app_frame(page)
        if f:
            try:
                if f.locator('body').inner_text(timeout=1000).strip():
                    return f
            except Exception:
                pass
        time.sleep(1)
    raise TimeoutError('MindMerge did not load. Are you signed in?')


def wait_quiet(frame, sec=12):
    """Wait until no loading text is on screen, so the cut has no spinners."""
    end = time.time() + sec
    while time.time() < end:
        try:
            txt = frame.locator('body').inner_text(timeout=1000)
            if 'Loading' not in txt and 'Checking' not in txt and 'Drafting' not in txt:
                return
        except Exception:
            pass
        time.sleep(0.5)


def smooth_scroll(frame, pixels, steps=40):
    for _ in range(steps):
        frame.evaluate(f'window.scrollBy(0, {pixels / steps})')
        time.sleep(0.03)


def click(frame, role=None, name=None, text=None, manual_hint=''):
    """Click by accessible name or visible text; fall back to asking for a manual click."""
    try:
        loc = frame.get_by_role(role, name=name) if role else frame.get_by_text(text, exact=False)
        loc.first.scroll_into_view_if_needed(timeout=3000)
        loc.first.hover(timeout=3000)
        pause(0.4)
        loc.first.click(timeout=5000)
        return True
    except Exception:
        input(f'  -> Please {manual_hint or ("click " + (name or text))} by hand, then press Enter... ')
        return False


def nav(frame, item):
    click(frame, 'button', item, manual_hint=f'open "{item}" in the MindMerge sidebar')
    wait_quiet(frame)
    pause(1.0)


def main():
    global T0
    MARKERS.write_text('', encoding='utf-8')
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(PROFILE),
            channel=CHANNEL,
            headless=False,
            viewport={'width': 1536, 'height': 864},     # 125% zoom look, recorded at 1080p
            device_scale_factor=1.25,
            record_video_dir=str(OUT),
            record_video_size={'width': 1920, 'height': 1080},
        )
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.goto(f'{APP_BASE}/home')
        print('Sign in if asked (only the first time). Waiting for MindMerge...', flush=True)
        frame = wait_app(page)

        # No cookie banner in the footage
        try:
            page.get_by_role('button', name='Only necessary').click(timeout=3000)
        except Exception:
            pass

        wait_quiet(frame)
        T0 = time.time()
        mark('START (cut everything before this)')

        # Scene 7: Intent Alignments, PLAT-33512 score 16
        nav(frame, 'Intent Alignments')
        mark('S7 Intent Alignments: ranked stories, PLAT-33512 score 16')
        pause(4)

        # Scene 8: Details with the rule breakdown
        try:
            frame.get_by_placeholder('Key or title...').fill(STORY)
            pause(1.0)
        except Exception:
            pass
        click(frame, 'button', f'View details of {STORY}', manual_hint=f'click Details for {STORY}')
        mark('S8 Details: rule breakdown (+3 +3 +3 +3 +2 +2)')
        pause(6)
        click(frame, 'button', 'Close', manual_hint='close the Details dialog')
        pause(1)

        # Scene 9: Start alignment, questions with reasons and sources, invite players
        mark('S9 Start alignment -> questions -> invite players (AI agent role)')
        input('  -> Do scene 9 by hand now: Start alignment, show the questions (scroll slowly), '
              'open Invite players with the AI agent role. Press Enter when done... ')

        # Scene 10: PM answers privately (terminal part recorded separately)
        mark('S10 PM answers privately')
        input('  -> Answer as the PM (Payment pending). Press Enter when done... ')

        # Scene 11-12: REVEAL, the aha moment
        mark('S11 REVEAL: three outcomes (hold 3 s, then slow scroll over the cards)')
        input('  -> Open the Reveal for PLAT-33512 (Intent Alignments -> PLAT-33512 -> Reveal). '
              'Press Enter when the three outcome cards are on screen... ')
        wait_quiet(frame)
        pause(3)
        smooth_scroll(frame, 300)
        pause(5)
        mark('S12 Zoom target: James + AI agent card (payment failed, new charge)')
        pause(4)

        # Scene 14: Merge, PM picks Payment pending, Approve and save to Jira
        mark('S14 Merge: select PENDING, Approve and save to Jira')
        input('  -> Open Merge, select "Mark the order as PENDING...", draft examples, click '
              '"Approve and save to Jira". Press Enter when saved... ')
        pause(2)

        # Scene 14b: Jira issue panel, Agreed, version 1
        page.goto(f'{SITE}/browse/{STORY}')
        pause(6)
        mark('S14b Jira issue: MindMerge panel "Agreed · ready to estimate", version 1')
        input('  -> Scroll to the MindMerge panel so "Agreed examples v1" is visible. Press Enter... ')
        pause(3)

        # Scene 16: Test Check result, then a short Bug Check glimpse
        page.goto(f'{APP_BASE}/home')
        frame = wait_app(page)
        nav(frame, 'Test Check')
        mark('S16 Test Check: pick PLAT-33512, show COVERED / CONTRADICTS result')
        input('  -> Pick the completed alignment for PLAT-33512 so the result shows. Press Enter... ')
        pause(4)
        nav(frame, 'Bug Check')
        mark('S16b Bug Check glimpse')
        pause(3)

        # Scene 18: MCP tools page
        nav(frame, 'MCP tools')
        mark('S18 MCP tools: "Connect an AI coding agent", step 1 tools on')
        pause(3)
        smooth_scroll(frame, 500)
        pause(3)

        # Scene 19: Rovo Chat
        mark('S19 Rovo Chat: "Start a MindMerge intent alignment for PLAT-33512"')
        input('  -> Open Ask Rovo, pick the MindMerge agent, type the prompt and wait for the reply. '
              'Press Enter when the reply is on screen... ')
        pause(3)

        # Scene 23: MindMerge Challenge
        nav(frame, 'MindMerge Challenge')
        click(frame, 'button', 'Start MindMerge Challenge', manual_hint='click Start MindMerge Challenge')
        wait_quiet(frame)
        mark('S23 MindMerge Challenge: first question')
        pause(5)

        mark('END')
        ctx.close()   # the .webm files are written when the context closes

    print(f'\nDone. Clips: {OUT}\nScene markers: {MARKERS}')


if __name__ == '__main__':
    main()
