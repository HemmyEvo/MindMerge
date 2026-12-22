import pathlib
import time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(r'C:\Users\USER\Desktop\Symmetry\symmetry-for-jira\jitter')
DOCS = pathlib.Path(r'C:\Users\USER\Desktop\Symmetry\symmetry-for-jira\docs')
OUT = ROOT / 'real_demo' / 'clips'
OUT.mkdir(parents=True, exist_ok=True)

CHARS = (ROOT / 'characters').as_uri()
ICONS = (ROOT / 'icons').as_uri()
FONT_URL = (ROOT / 'real_demo' / 'fonts' / 'BricolageGrotesque.woff2').as_uri()
ARCH_PNG = (DOCS / 'MindMerge_Architecture.png').as_uri()

SHARED_HEAD = f"""
<meta charset="utf-8">
<style>
  @font-face {{
    font-family: 'Bricolage Grotesque';
    src: url('{FONT_URL}') format('woff2');
    font-weight: 200 800;
    font-style: normal;
    font-display: block;
  }}
  * {{ box-sizing: border-box; font-family: 'Bricolage Grotesque', -apple-system, BlinkMacSystemFont, sans-serif; }}
  body {{
    margin: 0; width: 1920px; height: 1080px; overflow: hidden;
    background: #070B19; color: #F8FAFC;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    position: relative;
  }}
  .bg-grid {{
    position: absolute; inset: 0; pointer-events: none;
    background-image:
      linear-gradient(rgba(148,163,184,0.06) 1px, transparent 1px),
      linear-gradient(90deg, rgba(148,163,184,0.06) 1px, transparent 1px);
    background-size: 64px 64px;
    mask-image: radial-gradient(circle at 50% 45%, #000 35%, transparent 85%);
    animation: gridDrift 18s linear infinite;
  }}
  .orb {{
    position: absolute; border-radius: 999px; filter: blur(90px); opacity: 0.40; pointer-events: none;
    animation: orbFloat 10s ease-in-out infinite alternate;
  }}
  .orb-1 {{ width: 680px; height: 680px; background: #2563EB; top: -180px; left: -120px; }}
  .orb-2 {{ width: 620px; height: 620px; background: #7C3AED; bottom: -200px; right: -100px; animation-delay: -4s; }}
  @keyframes gridDrift {{ from {{ transform: translateY(0); }} to {{ transform: translateY(64px); }} }}
  @keyframes orbFloat {{ from {{ transform: translate(0, 0) scale(1); }} to {{ transform: translate(45px, 30px) scale(1.08); }} }}
  @keyframes shakeAlert {{
    0%,100% {{ transform: translateX(0); }}
    20% {{ transform: translateX(-8px); }}
    40% {{ transform: translateX(8px); }}
    60% {{ transform: translateX(-5px); }}
    80% {{ transform: translateX(5px); }}
  }}
  .brand-pill {{
    position: fixed; top: 34px; left: 48px; z-index: 20;
    background: rgba(15, 23, 42, 0.78); border: 1px solid rgba(148,163,184,0.25);
    backdrop-filter: blur(14px); padding: 10px 20px; border-radius: 999px;
    font-size: 17px; font-weight: 700; color: #E2E8F0;
  }}
  .chapter-tag {{
    position: fixed; top: 34px; right: 48px; z-index: 20;
    background: rgba(37, 99, 235, 0.2); border: 1px solid rgba(96, 165, 250, 0.35);
    padding: 10px 20px; border-radius: 999px;
    font-size: 14px; font-weight: 700; letter-spacing: 0.12em; color: #93C5FD; text-transform: uppercase;
  }}
  .eyebrow {{
    font-size: 18px; font-weight: 700; letter-spacing: 0.14em; color: #60A5FA;
    text-transform: uppercase; margin-bottom: 14px; z-index: 2;
  }}
  .title {{
    font-size: 60px; font-weight: 800; margin: 0 0 38px; text-align: center;
    line-height: 1.08; letter-spacing: -0.025em; max-width: 1480px; z-index: 2;
    transition: all 0.5s cubic-bezier(.2,.8,.2,1);
  }}
</style>
"""

# Scenes 1-3: Friday Night (No third-party logos, plain text badges)
HTML_SC1_3 = f"""<!DOCTYPE html>
<html><head>{SHARED_HEAD}
<style>
  .stage {{ display: flex; gap: 34px; align-items: stretch; justify-content: center; width: 1620px; z-index: 2; }}
  .card {{
    background: rgba(255, 255, 255, 0.98); color: #0F172A; border-radius: 24px;
    padding: 34px; width: 510px;
    box-shadow: 0 30px 80px rgba(0, 0, 0, 0.45);
    opacity: 0; transform: translateY(32px) scale(0.96);
    transition: all 0.65s cubic-bezier(.2,.8,.2,1); position: relative;
  }}
  .card.show {{ opacity: 1; transform: translateY(0) scale(1); }}
  .card-head {{ display: flex; align-items: center; justify-content: space-between; margin-bottom: 18px; }}
  .badge {{ display: inline-flex; align-items: center; gap: 8px; padding: 7px 14px; border-radius: 999px; font-size: 14px; font-weight: 700; }}
  .b-blue {{ background: #DBEAFE; color: #1D4ED8; }}
  .b-red {{ background: #FEE2E2; color: #B91C1C; }}
  .b-slate {{ background: #E2E8F0; color: #334155; }}
  .avatar-row {{ display: flex; align-items: center; gap: 14px; margin-bottom: 14px; }}
  .avatar {{ width: 52px; height: 52px; border-radius: 999px; object-fit: cover; border: 2px solid #DBEAFE; }}
  .price {{ font-size: 52px; font-weight: 800; margin: 10px 0 14px; letter-spacing: -0.03em; }}
  .btn {{
    background: linear-gradient(135deg, #0052CC, #2563EB); color: #fff; border: none;
    border-radius: 14px; padding: 17px 26px; font-size: 20px; font-weight: 700; width: 100%;
    margin-top: 18px; transition: transform 0.25s ease, background 0.3s ease;
  }}
  .btn.clicking {{ transform: scale(0.96); background: #1E40AF; }}
  .alert {{
    background: #FEF2F2; border: 1.5px solid #FCA5A5; color: #991B1B;
    padding: 16px 18px; border-radius: 14px; font-size: 18px; font-weight: 700;
    margin-top: 16px; display: flex; align-items: center; gap: 12px;
  }}
  .alert.shake {{ animation: shakeAlert 0.55s ease; }}
  .readers {{ display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 16px; }}
  .r {{
    background: #F1F5F9; border: 1px solid #E2E8F0; padding: 14px; border-radius: 14px;
    display: flex; align-items: center; gap: 12px;
    opacity: 0; transform: translateY(12px); transition: all 0.45s ease;
  }}
  .r.pop {{ opacity: 1; transform: translateY(0); }}
  .r img {{ width: 40px; height: 40px; border-radius: 999px; object-fit: cover; flex-shrink: 0; }}
  .ai-badge {{
    width: 40px; height: 40px; border-radius: 12px; background: #1E293B; color: #93C5FD;
    display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 15px; flex-shrink: 0;
  }}
  .r-name {{ font-size: 16px; font-weight: 800; color: #0F172A; }}
  .r-val {{ font-size: 14px; font-weight: 600; color: #475569; margin-top: 2px; }}
</style></head><body>
  <div class="bg-grid"></div><div class="orb orb-1"></div><div class="orb orb-2"></div>
  <div class="brand-pill">MindMerge for Jira</div>
  <div class="chapter-tag">CHAPTER 01 · FRIDAY NIGHT</div>

  <div class="eyebrow" id="cap">ONE PURCHASE · £180</div>
  <h1 class="title" id="headline">Chloe buys concert tickets. One purchase.</h1>

  <div class="stage">
    <div class="card" id="c1">
      <div class="card-head">
        <span class="badge b-blue"><img src="{ICONS}/ticket.svg" width="16" height="16"> Checkout · 21:42</span>
        <img src="{ICONS}/lock.svg" width="20" height="20" style="opacity:.6">
      </div>
      <div class="avatar-row">
        <img class="avatar" src="{CHARS}/chloe.jpg">
        <div>
          <div style="font-size:21px;font-weight:800">Chloe · 2x Concert Tickets</div>
          <div style="font-size:15px;color:#64748B;font-weight:600">Standard Checkout</div>
        </div>
      </div>
      <div class="price">£180.00</div>
      <div style="color:#475569;font-size:18px;line-height:1.4">She taps Pay. The bank is slow to respond.</div>
      <button class="btn" id="paybtn">Pay £180.00</button>
    </div>

    <div class="card" id="c2">
      <div class="card-head">
        <span class="badge b-red"><img src="{ICONS}/alert.svg" width="16" height="16"> Timeout → Retry</span>
      </div>
      <div style="font-size:22px;font-weight:800;color:#0F172A">"Payment failed. Try again."</div>
      <div style="color:#475569;font-size:17px;margin-top:6px">She taps Pay again...</div>
      <div class="price" style="color:#DC2626">£360.00</div>
      <div class="alert" id="bankalert">
        <img src="{ICONS}/alert.svg" width="24" height="24">
        <span>2 Bank Alerts: £180.00 charged twice</span>
      </div>
    </div>

    <div class="card" id="c3">
      <div class="card-head">
        <span class="badge b-slate">Same Jira Story · 4 Readers</span>
      </div>
      <div style="font-size:22px;font-weight:800">4 Readers. 4 Pictures.</div>
      <div class="readers">
        <div class="r" id="r1"><img src="{CHARS}/sarah.jpg"><div><div class="r-name">Sarah (PM)</div><div class="r-val">Show pending</div></div></div>
        <div class="r" id="r2"><img src="{CHARS}/james.jpg"><div><div class="r-name">James (Dev)</div><div class="r-val">Mark failed</div></div></div>
        <div class="r" id="r3"><img src="{CHARS}/olivia.jpg"><div><div class="r-name">Olivia (QA)</div><div class="r-val">Retry same</div></div></div>
        <div class="r" id="r4"><div class="ai-badge">AI</div><div><div class="r-name">AI Agent</div><div class="r-val">New charge</div></div></div>
      </div>
    </div>
  </div>

  <script>
    document.fonts.ready.then(() => {{
      setTimeout(() => document.getElementById('c1').classList.add('show'), 250);
      setTimeout(() => {{
        const b = document.getElementById('paybtn');
        b.classList.add('clicking');
        b.textContent = 'Waiting on bank...';
      }}, 3500);
      setTimeout(() => {{
        document.getElementById('c2').classList.add('show');
        document.getElementById('cap').textContent = 'ONE PURCHASE · TWO CHARGES';
        document.getElementById('headline').textContent = 'One purchase. Two charges.';
      }}, 8000);
      setTimeout(() => document.getElementById('bankalert').classList.add('shake'), 9000);
      setTimeout(() => {{
        document.getElementById('c3').classList.add('show');
        document.getElementById('cap').textContent = 'SAME WORDS · DIFFERENT UNDERSTANDING';
        document.getElementById('headline').textContent = 'Agreeing out loud is not understanding the same thing.';
      }}, 15000);
      setTimeout(() => document.getElementById('r1').classList.add('pop'), 15600);
      setTimeout(() => document.getElementById('r2').classList.add('pop'), 16200);
      setTimeout(() => document.getElementById('r3').classList.add('pop'), 16800);
      setTimeout(() => document.getElementById('r4').classList.add('pop'), 17400);
    }});
  </script>
</body></html>"""

# Scenes 4-5: Refinement today vs MindMerge (NO planning poker) + Sprint pipeline
HTML_SC4_5 = f"""<!DOCTYPE html>
<html><head>{SHARED_HEAD}
<style>
  .slide {{
    position: absolute; inset: 0; display: flex; flex-direction: column;
    align-items: center; justify-content: center; padding: 70px;
    opacity: 0; transform: translateY(18px); transition: all 0.55s cubic-bezier(.2,.8,.2,1);
    z-index: 2; pointer-events: none;
  }}
  .slide.show {{ opacity: 1; transform: translateY(0); pointer-events: auto; }}
  .grid {{ display: grid; grid-template-columns: 1fr 1fr; gap: 38px; width: 1520px; }}
  .panel {{
    background: rgba(15, 23, 42, 0.78); border: 1px solid rgba(148, 163, 184, 0.24);
    backdrop-filter: blur(18px); border-radius: 26px; padding: 44px;
    box-shadow: 0 28px 70px rgba(0,0,0,0.45);
  }}
  .panel.highlight {{ border-color: rgba(96,165,250,0.6); background: rgba(15, 23, 42, 0.9); }}
  .panel-tag {{
    display: inline-flex; align-items: center; gap: 8px; padding: 7px 14px; border-radius: 999px;
    font-size: 14px; font-weight: 700; margin-bottom: 18px;
  }}
  .t-slate {{ background: rgba(148,163,184,0.16); color: #CBD5E1; }}
  .t-blue {{ background: rgba(37,99,235,0.22); color: #93C5FD; border: 1px solid rgba(96,165,250,0.35); }}
  .panel h2 {{ font-size: 36px; margin: 0 0 18px; }}
  .panel li {{ font-size: 23px; line-height: 1.55; color: #CBD5E1; margin-bottom: 12px; }}
  .pipe {{ display: flex; align-items: center; gap: 22px; width: 1560px; justify-content: center; }}
  .node {{
    background: rgba(15, 23, 42, 0.85); border: 1px solid rgba(148,163,184,0.28);
    border-radius: 22px; padding: 30px; width: 340px; text-align: left;
  }}
  .node.risk {{ border-color: #F59E0B; background: rgba(120, 53, 15, 0.25); }}
  .node.ok {{ border-color: #22C55E; background: rgba(20, 83, 45, 0.25); }}
  .arrow {{ font-size: 34px; color: #60A5FA; font-weight: 800; }}
</style></head><body>
  <div class="bg-grid"></div><div class="orb orb-1"></div><div class="orb orb-2"></div>
  <div class="brand-pill">MindMerge for Jira</div>
  <div class="chapter-tag">CHAPTER 02 · THE IDEA</div>

  <div class="slide show" id="s4">
    <div class="eyebrow">OTHER TOOLS CHECK THE WORDS · MINDMERGE CHECKS THE UNDERSTANDING</div>
    <h1 class="title">Refinement today vs. MindMerge</h1>
    <div class="grid">
      <div class="panel">
        <div class="panel-tag t-slate">Refinement Today</div>
        <h2>Checks code, tests &amp; words</h2>
        <ul>
          <li>Teams review pull requests, tests and security</li>
          <li>Story refinement asks if the text sounds good</li>
          <li>Hidden edge-case assumptions stay invisible until production</li>
        </ul>
      </div>
      <div class="panel highlight">
        <div class="panel-tag t-blue"><img src="{ICONS}/sparkles.svg" width="16" height="16"> MindMerge</div>
        <h2>Checks shared understanding</h2>
        <ul>
          <li>Everyone — PM, Dev, QA and AI agent — answers privately first</li>
          <li>Contradictions surface before estimation</li>
          <li>One human-approved version becomes the source of truth</li>
        </ul>
      </div>
    </div>
  </div>

  <div class="slide" id="s5">
    <div class="eyebrow">ONLY RISKY STORIES · BEFORE ESTIMATION · CHECKED AFTER CODING</div>
    <h1 class="title">Fits the sprint you already run</h1>
    <div class="pipe">
      <div class="node">
        <div style="font-size:14px;color:#93C5FD;font-weight:800">01 · AUTOMATIC RISK CHECK</div>
        <div style="font-size:26px;font-weight:800;margin:8px 0">9 Explainable Rules</div>
        <div style="font-size:18px;color:#CBD5E1">Every open Jira story is scored 0–20. Low-risk stories go straight on.</div>
      </div>
      <div class="arrow">→</div>
      <div class="node risk">
        <div style="font-size:14px;color:#FCD34D;font-weight:800">02 · INTENT ALIGNMENT</div>
        <div style="font-size:26px;font-weight:800;margin:8px 0">Risky Stories (Score 16)</div>
        <div style="font-size:18px;color:#FDE68A">Short blind alignment + approved version 1 before estimation.</div>
      </div>
      <div class="arrow">→</div>
      <div class="node ok">
        <div style="font-size:14px;color:#86EFAC;font-weight:800">03 · TEST &amp; BUG CHECK</div>
        <div style="font-size:26px;font-weight:800;margin:8px 0">Verify After Coding</div>
        <div style="font-size:18px;color:#DCFCE7">Reported test expectations are checked against approved version 1.</div>
      </div>
    </div>
  </div>

  <script>
    document.fonts.ready.then(() => {{
      setTimeout(() => {{
        document.getElementById('s4').classList.remove('show');
        document.getElementById('s5').classList.add('show');
      }}, 14500);
    }});
  </script>
</body></html>"""

# Scene 16: Architecture Diagram
HTML_SC16 = f"""<!DOCTYPE html>
<html><head>{SHARED_HEAD}
<style>
  .arch-wrap {{
    background: #ffffff; border-radius: 24px; padding: 24px;
    box-shadow: 0 30px 90px rgba(0,0,0,0.55); z-index: 2; max-width: 1480px;
  }}
  .arch-wrap img {{ display: block; max-width: 1420px; max-height: 760px; width: auto; height: auto; border-radius: 12px; }}
</style></head><body>
  <div class="bg-grid"></div><div class="orb orb-1"></div><div class="orb orb-2"></div>
  <div class="brand-pill">MindMerge for Jira</div>
  <div class="chapter-tag">NATIVE TO JIRA</div>
  <div class="eyebrow">BUILT NATIVELY ON ATLASSIAN FORGE · ROVO · ATLASSIAN MCP</div>
  <div class="arch-wrap"><img src="{ARCH_PNG}"></div>
</body></html>"""

# Scene 17: Same Friday, Chloe pays once
HTML_SC17 = f"""<!DOCTYPE html>
<html><head>{SHARED_HEAD}
<style>
  .card {{
    background: rgba(255,255,255,0.98); color: #0F172A; border-radius: 26px;
    padding: 44px 54px; box-shadow: 0 30px 80px rgba(0,0,0,0.45); max-width: 900px; width: 100%; z-index: 2;
  }}
  .ok {{
    background: #DCFCE7; border: 1.5px solid #86EFAC; color: #166534;
    padding: 20px 26px; border-radius: 16px; font-size: 26px; font-weight: 800;
    margin: 24px 0; display: flex; align-items: center; justify-content: center; gap: 12px;
  }}
</style></head><body>
  <div class="bg-grid"></div><div class="orb orb-1"></div><div class="orb orb-2"></div>
  <div class="brand-pill">MindMerge for Jira</div>
  <div class="chapter-tag">CHAPTER 08 · FRIDAY, AGAIN</div>
  <div class="eyebrow">ONE AGREED OUTCOME · ONE CHARGE</div>
  <h1 class="title">Same Friday. Same slow bank. Chloe pays once.</h1>
  <div class="card">
    <div style="display:flex;align-items:center;justify-content:center;gap:14px">
      <img src="{CHARS}/chloe.jpg" style="width:54px;height:54px;border-radius:999px;object-fit:cover">
      <div style="font-size:28px;font-weight:800">2x Concert Tickets · £180.00</div>
    </div>
    <div class="ok"><img src="{ICONS}/check.svg" width="28" height="28"> Payment pending → Paid once · Order confirmed</div>
    <div style="color:#475569;font-size:20px;font-weight:600;text-align:center">Timeout handled as PENDING per Jira Agreement v1</div>
  </div>
</body></html>"""

# Scene 20: Thank you (NO third-party marks/logos)
HTML_SC20 = f"""<!DOCTYPE html>
<html><head>{SHARED_HEAD}</head><body>
  <div class="bg-grid"></div><div class="orb orb-1"></div><div class="orb orb-2"></div>
  <div class="chapter-tag">CODEGEIST 2026</div>
  <div class="eyebrow">THANK YOU · MINDMERGE FOR JIRA</div>
  <h1 class="title" style="font-size:68px;margin-bottom:24px">Different minds. One intent.</h1>
  <div style="font-size:28px;color:#CBD5E1;line-height:1.6;text-align:center;max-width:1100px;z-index:2">
    Try the 90-second <strong style="color:#fff">MindMerge Challenge</strong> right from the Jira sidebar,<br>
    and align every intent before a single line of code is written.
  </div>
  <div style="margin-top:34px;font-size:22px;color:#93C5FD;font-weight:700;z-index:2">
    Built by Shilpa, Emmanuel &amp; Charvi
  </div>
</body></html>"""


def record_html(name, html, seconds):
    html_path = OUT / f'{name}.html'
    html_path.write_text(html, encoding='utf-8')
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(
            viewport={'width': 1920, 'height': 1080},
            record_video_dir=str(OUT),
            record_video_size={'width': 1920, 'height': 1080},
        )
        page = ctx.new_page()
        page.goto(html_path.as_uri(), wait_until='load', timeout=30000)
        page.evaluate('() => document.fonts.ready')
        time.sleep(seconds)
        video_path = pathlib.Path(page.video.path())
        ctx.close()
        browser.close()
    target = OUT / f'{name}.webm'
    if target.exists():
        target.unlink()
    video_path.rename(target)
    print(f'Recorded {target.name}', flush=True)


if __name__ == '__main__':
    record_html('clip_01_friday_night', HTML_SC1_3, 25)
    record_html('clip_02_problem_idea', HTML_SC4_5, 25)
    record_html('clip_16_architecture', HTML_SC16, 9)
    record_html('clip_17_friday_again', HTML_SC17, 9)
    record_html('clip_20_thank_you', HTML_SC20, 11)
