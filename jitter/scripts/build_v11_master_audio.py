import asyncio
import math
import os
import struct
import subprocess
import wave
import edge_tts
import imageio_ffmpeg

VOICE = "en-US-BrianMultilingualNeural"
OUT_DIR = os.path.abspath("jitter/voices")
SEG_DIR = os.path.join(OUT_DIR, "v11_segments")
SFX_DIR = os.path.abspath("jitter/sfx")
os.makedirs(SEG_DIR, exist_ok=True)

# Exact 11 chapters from MindMerge_Demo_Video_Guide_and_Script_v11.docx (0:00 - 4:40 = 280.0s)
CHAPTERS = [
    (
        "ch01",
        0.0,
        "-2%",
        "Friday night. Chloe is buying concert tickets. One hundred and eighty pounds. She taps Pay... and the bank is slow. The app says: payment failed, try again. So she does... Two payments. Three hundred and sixty pounds. Nobody was careless. Same story. Four readers. Four different pictures.",
    ),
    (
        "ch02",
        22.0,
        "-2%",
        "This isn't one bad Friday. It happens on software teams every single week. And now AI coding agents read those same stories... and build them in minutes. AI doesn't fix the misunderstanding... It ships it faster! Teams already trust planning poker: everyone sizes privately, then reveals. MindMerge does that for meaning. Only risky stories get a short intent alignment, before estimation. After coding, the agent's tests are checked against what the team agreed.",
    ),
    (
        "ch03",
        50.0,
        "-3%",
        "Let's rewind to Monday, inside Jira. Nine simple rules score every story. Chloe's checkout story scores thirteen, and MindMerge shows exactly why. Low-risk stories? Skip, with a reason. It finds past bugs linked to this story. AI suggests a gap the rules can't see, but Sarah decides. One question matters most: the bank doesn't reply in ten seconds. What should happen?",
    ),
    (
        "ch04",
        80.0,
        "-4%",
        "Sarah, James and Olivia answer privately, before anyone discusses it. The AI coding agent joins through Atlassian MCP, and answers too. Like a teammate. ... And then... the reveal. One story... three different outcomes. Sarah expects pending. Olivia would retry the same payment. James and the agent expect failure... and a new charge. That's Friday night. Caught on Monday morning.",
    ),
    (
        "ch05",
        115.0,
        "-3%",
        "The agent wants to start coding. MindMerge says: not aligned yet. So the agent doesn't guess... It asks! Sarah settles it: a timeout means pending. Never a second charge. She approves version one, saved to the Jira story. Now the team estimates the right thing.",
    ),
    (
        "ch06",
        140.0,
        "-2%",
        "The agent reads version one, writes its tests, and reports them back to MindMerge. Two contradictions... Caught. A timeout marked failed. A retry that charges again. The agent fixes them. Re-checks... Zero! One case still needs a human, and MindMerge says so. It checks what the tests expect, not the code itself.",
    ),
    (
        "ch07",
        170.0,
        "-3%",
        "For the Atlassian MCP bonus: MindMerge gives any coding agent five tools through the Atlassian MCP server. Every call uses the person's own Jira permissions. Judges can connect their own agent in three steps. In Rovo, anyone can start an alignment, or check its result. Built natively on Forge. AI runs on Forge, and no data leaves Atlassian. Over three thousand three hundred automated tests.",
    ),
    (
        "ch08",
        205.0,
        "-4%",
        "Same Friday. Same slow bank. This time the agreed behaviour says: pending, never twice... Chloe pays once.",
    ),
    (
        "ch09",
        218.0,
        "-2%",
        "What you can install today: risk scoring with AI suggestions, private intent alignments, versioned agreements saved to Jira, five MCP tools, a Rovo agent, and Test Check. Try it yourself in the MindMerge Challenge: sixty seconds, no setup.",
    ),
    (
        "ch10",
        238.0,
        "-4%",
        "What's next? A pilot with real teams in January. Then the Marketplace. Then Bitbucket pull requests, Confluence requirements and incidents, all checked against what the team agreed. ... Here's our vision... AI is writing more of our software every day. But speed is useless if we build the wrong thing. MindMerge makes sure every team, and every AI agent, starts from one shared intent... before a single line of code is written!",
    ),
    (
        "ch11",
        262.0,
        "-5%",
        "Thank you to Atlassian and the Forge, Rovo and Teamwork Graph teams for Codegeist twenty twenty-six, to Devpost, and to the judges for your time. From Shilpa, Emmanuel and Charvi: thank you for the chance to build this. Building faster matters. Building the right thing matters more... Different minds. One intent.",
    ),
]

SFX_CUES = [
    ("01-apple-tap-glass.wav", 4.8, 0.55),
    ("06-apple-alert-warm.wav", 9.0, 0.50),
    ("03-apple-air-whoosh-in.wav", 21.7, 0.35),
    ("05-apple-rewind-shimmer.wav", 49.7, 0.45),
    ("15-apple-sparkle-ai.wav", 66.0, 0.40),
    ("07-apple-reveal-bloom.wav", 93.0, 0.50),
    ("13-apple-lock-click.wav", 115.0, 0.40),
    ("16-apple-check-confirm.wav", 156.0, 0.50),
    ("14-apple-node-ping.wav", 170.0, 0.40),
    ("08-apple-success-triad.wav", 209.0, 0.50),
    ("12-apple-tab-switch.wav", 218.0, 0.35),
    ("18-apple-outro-resolve.wav", 262.0, 0.45),
]


def make_ambient_bed(path, duration_sec=280.0, sr=44100):
    """Synthesizes a warm, royalty-free ambient pad bed (C-G-Am-F progression)."""
    n_samples = int(duration_sec * sr)
    chords = [
        (130.81, 196.00, 246.94, 329.63),  # Cmaj7
        (98.00, 146.83, 196.00, 246.94),   # G6
        (110.00, 164.81, 220.00, 261.63),  # Am7
        (87.31, 130.81, 174.61, 220.00),   # Fmaj7
    ]
    with wave.open(path, "w") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        chunk = bytearray()
        for i in range(n_samples):
            t = i / sr
            chord = chords[int(t // 8) % len(chords)]
            env = 0.85 + 0.15 * math.sin(2 * math.pi * 0.125 * t)
            fade = 1.0
            if t < 1.5:
                fade = t / 1.5
            elif t > duration_sec - 3.0:
                fade = max(0.0, (duration_sec - t) / 3.0)
            val = sum(math.sin(2 * math.pi * f * t) for f in chord) / len(chord)
            sample = int(max(-32767, min(32767, val * env * fade * 2600)))
            chunk += struct.pack("<h", sample)
            if len(chunk) >= 88200:
                wf.writeframes(chunk)
                chunk.clear()
        if chunk:
            wf.writeframes(chunk)


async def gen_segments():
    for cid, _start, rate, text in CHAPTERS:
        out = os.path.join(SEG_DIR, f"{cid}.mp3")
        comm = edge_tts.Communicate(text, VOICE, rate=rate, pitch="+1Hz")
        await comm.save(out)
        print(f"Generated {cid} -> {out}")


def main():
    asyncio.run(gen_segments())
    bed_wav = os.path.join(SEG_DIR, "ambient_bed.wav")
    make_ambient_bed(bed_wav, duration_sec=280.0)
    print(f"Generated ambient bed -> {bed_wav}")

    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    inputs = ["-i", bed_wav]
    filter_parts = ["[0:a]volume=0.35,aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=mono[bed]"]
    mix_labels = ["[bed]"]

    idx = 1
    for cid, start_sec, _rate, _text in CHAPTERS:
        seg_path = os.path.join(SEG_DIR, f"{cid}.mp3")
        inputs.extend(["-i", seg_path])
        delay_ms = int(start_sec * 1000)
        lbl = f"v{idx}"
        filter_parts.append(
            f"[{idx}:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=mono,adelay={delay_ms}|{delay_ms}[{lbl}]"
        )
        mix_labels.append(f"[{lbl}]")
        idx += 1

    for sfx_name, start_sec, vol in SFX_CUES:
        sfx_path = os.path.join(SFX_DIR, sfx_name)
        if not os.path.exists(sfx_path):
            continue
        inputs.extend(["-i", sfx_path])
        delay_ms = int(start_sec * 1000)
        lbl = f"s{idx}"
        filter_parts.append(
            f"[{idx}:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=mono,volume={vol},adelay={delay_ms}|{delay_ms}[{lbl}]"
        )
        mix_labels.append(f"[{lbl}]")
        idx += 1

    filter_parts.append(
        f"{''.join(mix_labels)}amix=inputs={len(mix_labels)}:duration=first:normalize=0,loudnorm=I=-14:TP=-1:LRA=11[outa]"
    )
    out_mp3 = os.path.join(OUT_DIR, "v11-full-mix-4m40.mp3")
    cmd = [
        ffmpeg,
        "-y",
        *inputs,
        "-filter_complex",
        ";".join(filter_parts),
        "-map",
        "[outa]",
        "-t",
        "280",
        "-c:a",
        "libmp3lame",
        "-b:a",
        "192k",
        out_mp3,
    ]
    subprocess.run(cmd, check=True)
    print(f"Mastered 4:40 audio with SFX + music bed -> {out_mp3}")


main()
