"""
Generate the v10 voiceover (24 scenes) with Microsoft Edge neural TTS. Free, no sign-in.

Run from the repo folder on your own computer (needs internet):
    python -m pip install edge-tts imageio-ffmpeg
    python jitter/scripts/generate_v10_voice_edge.py

Output: jitter/voices/v10b/scene-01.mp3 ... scene-24.mp3 (one file per scene, with the
<break> pauses from voiceover-script.md turned into real silence). Send the folder to
Charvi/Claude to assemble the final video.
"""
import asyncio
import os
import re
import subprocess

import edge_tts
import imageio_ffmpeg

VOICE = os.environ.get('MM_VOICE', 'en-US-AndrewMultilingualNeural')
OUT_NAME = os.environ.get('MM_OUT', 'v10d')
# One steady delivery for every scene: same voice, same pace, same pitch.
RATE = os.environ.get('MM_RATE', '+10%')

# Per-scene delivery: (rate, pitch). Faster and a touch higher = more energy;
# slower and lower = weight. Tuned to the story beats in voiceover-script.md.
PROSODY = {
    1: ('-4%', '-2Hz'),   # Friday night: calm, intimate
    2: ('+0%', '+0Hz'),   # two charges: the sting
    3: ('-2%', '-1Hz'),
    4: ('+6%', '+2Hz'),   # AI ships it faster: urgency
    5: ('+2%', '+0Hz'),
    6: ('+8%', '+3Hz'),   # meet MindMerge: lift
    7: ('+4%', '+1Hz'),
    8: ('+4%', '+1Hz'),
    9: ('+4%', '+1Hz'),
    10: ('+4%', '+1Hz'),
    11: ('+2%', '+3Hz'),  # the reveal: the aha
    12: ('-4%', '-1Hz'),  # caught on Monday: land it
    13: ('+4%', '+1Hz'),
    14: ('+2%', '+0Hz'),
    15: ('+6%', '+2Hz'),  # contradictions, zero: payoff
    16: ('+4%', '+1Hz'),
    17: ('-2%', '-1Hz'),  # architecture: confident, steady
    18: ('+4%', '+1Hz'),
    19: ('+4%', '+1Hz'),
    20: ('+6%', '+2Hz'),  # proud of: pride
    21: ('-6%', '-2Hz'),  # Chloe pays once: warm
    22: ('-2%', '+0Hz'),  # vision
    23: ('+8%', '+3Hz'),  # call to action
    24: ('-4%', '-1Hz'),  # thank you
}
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SCRIPT = os.path.join(ROOT, 'scripts', 'voiceover-script.md')
OUT = os.path.join(ROOT, 'voices', OUT_NAME)
TMP = os.path.join(OUT, '_parts')
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
os.makedirs(TMP, exist_ok=True)


def scenes():
    text = open(SCRIPT, encoding='utf-8').read()
    for m in re.finditer(r'\*\*Scene (\d+) \(([\d:]+) – ([\d:]+)\)\*\*.*?\n  > (.+)', text):
        yield int(m.group(1)), m.group(4).strip()


def split_breaks(line):
    """'A. <break time="0.6s" /> B.' -> [('A.', 0.6), ('B.', 0)]"""
    parts, pos = [], 0
    for m in re.finditer(r'<break time="([\d.]+)s"\s*/>', line):
        parts.append((line[pos:m.start()].strip(), float(m.group(1))))
        pos = m.end()
    parts.append((line[pos:].strip(), 0.0))
    return [(t, b) for t, b in parts if t]


async def tts(text, path, n):
    # Keep each scene's energy (PROSODY), but on a faster base pace and with a
    # gentler pitch range, so the voice stays recognisably the same throughout.
    r0, p0 = PROSODY.get(n, ('+0%', '+0Hz'))
    rate = f"{int(r0.rstrip('%')) + int(RATE.rstrip('%')):+d}%"
    pitch = f"{round(int(p0.rstrip('Hz')) / 2):+d}Hz"
    # Same voice and settings every time (no fallback); just retry patiently.
    attempts = [(VOICE, rate, pitch)] * 4
    last = None
    for voice, r, pt in attempts:
        for _ in range(2):
            try:
                await edge_tts.Communicate(text, voice, rate=r, pitch=pt).save(path)
                if os.path.getsize(path) > 0:
                    if voice != VOICE or pt != pitch:
                        print(f'  scene {n}: fell back to {voice} {r} {pt}', flush=True)
                    return
            except Exception as e:
                last = e
                print(f'  scene {n}: retry after {type(e).__name__}: {e}', flush=True)
                await asyncio.sleep(5)
    raise RuntimeError(f'scene {n} failed: {last}')


def silence(path, sec):
    subprocess.run([FFMPEG, '-y', '-loglevel', 'error', '-f', 'lavfi', '-i',
                    'anullsrc=r=24000:cl=mono', '-t', f'{sec}', '-c:a', 'libmp3lame', '-q:a', '2', path], check=True)


async def main():
    for n, line in scenes():
        done = os.path.join(OUT, f'scene-{n:02d}.mp3')
        if os.path.exists(done) and os.path.getsize(done) > 0:
            print('skip (already made)', done, flush=True)
            continue
        pieces = []
        for i, (txt, brk) in enumerate(split_breaks(line)):
            p = os.path.join(TMP, f's{n:02d}_{i}.mp3')
            await tts(txt.replace('"', ''), p, n)
            pieces.append(p)
            if brk:
                s = os.path.join(TMP, f's{n:02d}_{i}_b.mp3')
                silence(s, brk)
                pieces.append(s)
        lst = os.path.join(TMP, f's{n:02d}.txt')
        with open(lst, 'w', encoding='utf-8') as f:
            for p in pieces:
                f.write(f"file '{p}'\n")
        out = os.path.join(OUT, f'scene-{n:02d}.mp3')
        subprocess.run([FFMPEG, '-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', lst,
                        '-ar', '48000', '-ac', '1', '-c:a', 'libmp3lame', '-q:a', '2', out], check=True)
        print('saved', out, flush=True)
    print(f'\nDone: {OUT}')


if __name__ == '__main__':
    asyncio.run(main())
