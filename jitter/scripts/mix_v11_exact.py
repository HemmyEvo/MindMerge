import json
import os
import re
import subprocess
import imageio_ffmpeg

OUT_DIR = os.path.abspath("jitter/voices")
SEG_DIR = os.path.join(OUT_DIR, "v11_segments")
SFX_DIR = os.path.abspath("jitter/sfx")
ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()


def get_dur_sec(path):
    r = subprocess.run([ffmpeg, "-i", path], capture_output=True, text=True)
    m = re.search(r"Duration:\s*(\d+):(\d+):(\d+\.\d+)", r.stderr)
    if not m:
        raise RuntimeError(f"Could not read duration for {path}")
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))


GAP = 0.45
cursor = 0.0
windows = []
for i in range(1, 12):
    cid = f"ch{i:02d}"
    p = os.path.join(SEG_DIR, f"{cid}.mp3")
    dur = get_dur_sec(p)
    start = round(cursor, 3)
    end = round(start + dur, 3)
    windows.append({"id": cid, "path": p, "start": start, "end": end, "dur": dur})
    cursor = end + GAP

total_dur = round(windows[-1]["end"] + 2.0, 3)

# Relative SFX cues (chapter_index_1based, offset_sec_into_chapter, sfx_file, volume)
REL_SFX = [
    (1, 4.8, "01-apple-tap-glass.wav", 0.55),
    (1, 9.0, "06-apple-alert-warm.wav", 0.50),
    (2, -0.25, "03-apple-air-whoosh-in.wav", 0.35),
    (3, -0.25, "05-apple-rewind-shimmer.wav", 0.45),
    (3, 15.0, "15-apple-sparkle-ai.wav", 0.40),
    (4, 13.0, "07-apple-reveal-bloom.wav", 0.50),
    (5, 0.0, "13-apple-lock-click.wav", 0.40),
    (6, 14.0, "16-apple-check-confirm.wav", 0.50),
    (7, 0.0, "14-apple-node-ping.wav", 0.40),
    (8, 3.5, "08-apple-success-triad.wav", 0.50),
    (9, -0.2, "12-apple-tab-switch.wav", 0.35),
    (11, 0.0, "18-apple-outro-resolve.wav", 0.45),
]

bed_mp3 = os.path.abspath("jitter/sfx/bg-music-cc0.mp3")
inputs = ["-i", bed_mp3]
fade_out_start = max(0.0, total_dur - 3.5)
filter_parts = [
    f"[0:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=mono,volume=0.14,afade=t=in:st=0:d=1.5,afade=t=out:st={fade_out_start}:d=3.5[bed]"
]
mix_labels = ["[bed]"]

idx = 1
for w in windows:
    inputs.extend(["-i", w["path"]])
    d_ms = int(w["start"] * 1000)
    lbl = f"v{idx}"
    filter_parts.append(
        f"[{idx}:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=mono,adelay={d_ms}|{d_ms}[{lbl}]"
    )
    mix_labels.append(f"[{lbl}]")
    idx += 1

for ch_num, off, sfx_name, vol in REL_SFX:
    sfx_path = os.path.join(SFX_DIR, sfx_name)
    if not os.path.exists(sfx_path):
        continue
    t = max(0.0, windows[ch_num - 1]["start"] + off)
    inputs.extend(["-i", sfx_path])
    d_ms = int(t * 1000)
    lbl = f"s{idx}"
    filter_parts.append(
        f"[{idx}:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=mono,volume={vol},adelay={d_ms}|{d_ms}[{lbl}]"
    )
    mix_labels.append(f"[{lbl}]")
    idx += 1

filter_parts.append(
    f"{''.join(mix_labels)}amix=inputs={len(mix_labels)}:duration=first:normalize=0,loudnorm=I=-14:TP=-1:LRA=11[outa]"
)
out_mp3 = os.path.join(OUT_DIR, "v11-full-mix-synced.mp3")
subprocess.run(
    [
        ffmpeg,
        "-y",
        *inputs,
        "-filter_complex",
        ";".join(filter_parts),
        "-map",
        "[outa]",
        "-t",
        str(total_dur),
        "-c:a",
        "libmp3lame",
        "-b:a",
        "192k",
        out_mp3,
    ],
    check=True,
)
print("WINDOWS_JSON=" + json.dumps([{"id": w["id"], "startMs": int(w["start"] * 1000), "endMs": int((w["end"] + GAP) * 1000)} for w in windows]))
print("TOTAL_MS=" + str(int(total_dur * 1000)))
