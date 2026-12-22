import asyncio
import json
import os
import re
import subprocess
import edge_tts
import imageio_ffmpeg

CLIPS_DIR = os.path.abspath("jitter/real_demo/clips")
WORK_DIR = os.path.abspath("jitter/real_demo/work")
OUT_MP4 = os.path.abspath("jitter/MindMerge_Codegeist_2026_Real_Demo.mp4")
os.makedirs(WORK_DIR, exist_ok=True)

VOICE = "en-US-BrianMultilingualNeural"
XFADE_DUR = 0.40
TRANSITIONS = [
    "smoothleft", "fade", "slideleft", "smoothleft", "wipeleft",
    "fade", "smoothleft", "slideleft", "dissolve", "smoothleft",
    "fade", "slideleft", "smoothleft", "wipeleft", "fade", "dissolve",
]
ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()

# (clip_filename, fallback_trim_start_sec, narration_text)
SEGMENTS = [
    (
        "clip_01_friday_night.webm",
        0.0,
        "Friday night. Chloe is buying concert tickets. One hundred and eighty pounds. She taps Pay. The bank is slow. The app says: payment failed, try again. She does. Two payments. Three hundred and sixty pounds. Nobody was careless. The PM, the developer, the tester and the AI agent all read the same story and nodded. Agreeing out loud is not the same as understanding the same thing.",
    ),
    (
        "clip_02_problem_idea.webm",
        0.0,
        "Teams already review code, tests and security. Almost nobody checks whether everyone understood the story the same way. Agreeing with the words isn't the same as understanding them. MindMerge surfaces hidden assumptions before they become escaped defects. It fits the sprint you already run. Every story gets an automatic risk check. Risky ones get a short intent alignment and an agreed version before estimation. The rest go straight on. After coding, the agent's tests are checked against that version.",
    ),
    (
        "clip_06_intent_alignments.webm",
        0.0,
        "Rewind to Monday, before the team estimated Chloe's story. Nine explainable rules score every story, and this one scores sixteen. Every point is explained.",
    ),
    (
        "clip_07_start_and_q1.webm",
        0.0,
        "Related past bugs come from Jira links and search. AI points out a gap the rules can't see: what if Chloe closes the bank's security check? It advises. Sarah decides. Then one question: you press Pay, the bank doesn't respond. What should happen?",
    ),
    (
        "clip_04_pm_round_view.webm",
        10.0,
        "Sarah, James and Olivia answer privately, before any discussion.",
    ),
    (
        "clip_08_mcp_terminal.webm",
        0.0,
        "The AI coding agent joins through Atlassian MCP and gives its own reading, like a teammate.",
    ),
    (
        "clip_05_jira_issue_panel.webm",
        4.0,
        "Then the reveal. One story. Three outcomes. Sarah expects pending. Olivia would retry the same payment. James and the agent expect failure and a new charge. That's Friday night, caught on Monday morning.",
    ),
    (
        "clip_10_mcp_guardrail.webm",
        0.0,
        "Before the team agrees, the agent asks for the approved examples. MindMerge's answer: nothing is approved yet, so check with the team, don't guess.",
    ),
    (
        "clip_11_approve_and_panel.webm",
        0.0,
        "Sarah settles it: a timeout means pending, never a second charge. She approves version one, saved to the Jira story. Now the team estimates the right thing.",
    ),
    (
        "clip_12_13_mcp_terminal.webm",
        0.0,
        "The coding agent reads version one, but its earlier test draft still reflects the old assumption. MindMerge identifies two contradictions: timeout marked failed, and retry creating another charge.",
    ),
    (
        "clip_06_test_and_bug_check.webm",
        4.5,
        "The agent revises those reported expectations, then submits again. Zero contradictions detected; one unmatched case still needs human review. MindMerge checks reported test expectations, not executable code.",
    ),
    (
        "clip_14_mcp_tools_and_skill.webm",
        0.0,
        "For the Atlassian MCP bonus: MindMerge exposes five tools through the Atlassian MCP server, with the rovo:mcp module. Every call runs with the user's own Jira permissions, and every test report carries its agreement version. The app has setup guides, and an open-source SKILL.md teaches any agent the loop.",
    ),
    (
        "clip_15_rovo_chat.webm",
        0.0,
        "Rovo can start an intent alignment or retrieve its result.",
    ),
    (
        "clip_16_architecture.webm",
        0.0,
        "Built natively on Forge, with Rovo and Atlassian MCP. Private answers are enforced on the server.",
    ),
    (
        "clip_17_friday_again.webm",
        0.0,
        "Same Friday. Same slow bank. This time the agreed behaviour says payment pending, never a second charge. Chloe pays once.",
    ),
    (
        "clip_18_tour.webm",
        0.0,
        "What judges can install today: risk scoring with AI suggestions, private intent alignments, versioned agreements, five MCP tools, Test Check and Bug Check.",
    ),
    (
        "clip_19_challenge.webm",
        0.0,
        "Install MindMerge and take the ninety-second Challenge. Building faster matters. Building the right thing matters more. MindMerge bridges the gap between what is written, what is understood and what is built. Different minds. One intent.",
    ),
    (
        "clip_20_thank_you.webm",
        0.0,
        "Thank you for watching. Try the MindMerge Challenge right from the Jira sidebar, and align every intent before a single line of code is written.",
    ),
]


def get_dur(path):
    r = subprocess.run([ffmpeg, "-i", path], capture_output=True, text=True)
    m = re.search(r"Duration:\s*(\d+):(\d+):(\d+\.\d+)", r.stderr)
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))


async def gen_voices():
    out_paths = []
    for idx, (_clip, _trim, text) in enumerate(SEGMENTS, 1):
        p = os.path.join(WORK_DIR, f"vo_{idx:02d}.mp3")
        comm = edge_tts.Communicate(text, VOICE, rate="+4%", pitch="+1Hz")
        await comm.save(p)
        out_paths.append(p)
        print(f"Generated voice vo_{idx:02d}.mp3 ({get_dur(p):.2f}s)", flush=True)
    return out_paths


def main():
    manifest_path = os.path.join(CLIPS_DIR, "live_manifest.json")
    manifest = {}
    if os.path.exists(manifest_path):
        with open(manifest_path, "r", encoding="utf-8") as f:
            manifest = json.load(f)

    vo_paths = asyncio.run(gen_voices())
    norm_clips = []
    clip_durs = []
    audio_delays = []
    cursor_s = 0.0

    for idx, ((clip_name, fallback_trim, _text), vo_path) in enumerate(zip(SEGMENTS, vo_paths), 1):
        src = os.path.join(CLIPS_DIR, clip_name)
        src_dur = get_dur(src)
        trim_s = manifest.get(clip_name, fallback_trim)
        eff_trim = min(trim_s, max(0.0, src_dur - 3.0))
        raw_dur = max(1.0, src_dur - eff_trim)
        vo_dur = get_dur(vo_path)
        target_dur = max(vo_dur + 0.70, min(raw_dur, vo_dur + 1.5))
        pad_s = max(0.0, target_dur - raw_dur)

        norm_mp4 = os.path.join(WORK_DIR, f"norm_{idx:02d}.mp4")
        if raw_dur > target_dur + 0.15:
            speed = min(1.8, raw_dur / target_dur)
            vf = (
                f"setpts=PTS/{speed:.4f},fps=30,"
                "scale=1920:1080:force_original_aspect_ratio=decrease,"
                "pad=1920:1080:(ow-iw)/2:(oh-ih)/2,format=yuv420p"
            )
        else:
            vf = (
                "fps=30,scale=1920:1080:force_original_aspect_ratio=decrease,"
                "pad=1920:1080:(ow-iw)/2:(oh-ih)/2,format=yuv420p"
            )
            if pad_s > 0.05:
                vf += f",tpad=stop_mode=clone:stop_duration={pad_s:.3f}"

        subprocess.run(
            [
                ffmpeg, "-y", "-ss", f"{eff_trim:.2f}", "-i", src,
                "-t", f"{target_dur:.3f}", "-vf", vf, "-an",
                "-c:v", "libx264", "-preset", "fast", "-crf", "18", norm_mp4,
            ],
            check=True,
        )
        actual_dur = get_dur(norm_mp4)
        norm_clips.append(norm_mp4)
        clip_durs.append(actual_dur)
        start_ms = int((cursor_s + 0.20) * 1000)
        audio_delays.append((vo_path, start_ms))
        cursor_s += actual_dur - XFADE_DUR
        print(f"Prepared norm_{idx:02d}.mp4 ({actual_dur:.2f}s, vo={vo_dur:.2f}s, trim={eff_trim:.2f}s, start={start_ms}ms)", flush=True)

    # Chain clips with CapCut-style xfade transitions
    video_only = os.path.join(WORK_DIR, "video_xfade.mp4")
    v_inputs = []
    for c in norm_clips:
        v_inputs.extend(["-i", c])

    xfade_filters = []
    offset = 0.0
    prev_lbl = "[0:v]"
    for idx in range(1, len(norm_clips)):
        offset += clip_durs[idx - 1] - XFADE_DUR
        trans = TRANSITIONS[(idx - 1) % len(TRANSITIONS)]
        out_lbl = "[vout]" if idx == len(norm_clips) - 1 else f"[vx{idx}]"
        xfade_filters.append(
            f"{prev_lbl}[{idx}:v]xfade=transition={trans}:duration={XFADE_DUR:.2f}:offset={offset:.3f}{out_lbl}"
        )
        prev_lbl = out_lbl

    subprocess.run(
        [
            ffmpeg, "-y", *v_inputs,
            "-filter_complex", ";".join(xfade_filters),
            "-map", "[vout]", "-c:v", "libx264", "-preset", "fast", "-crf", "18",
            "-pix_fmt", "yuv420p", video_only,
        ],
        check=True,
    )

    total_sec = get_dur(video_only)

    # Clean voiceover-only mix (no copyrighted music) normalized to -14 LUFS
    inputs = []
    filters = []
    labels = []
    for i, (vo_p, d_ms) in enumerate(audio_delays):
        inputs.extend(["-i", vo_p])
        filters.append(
            f"[{i}:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=mono,adelay={d_ms}|{d_ms}[v{i}]"
        )
        labels.append(f"[v{i}]")

    filters.append(
        f"{''.join(labels)}amix=inputs={len(labels)}:duration=longest:normalize=0,loudnorm=I=-14:TP=-1:LRA=11[outa]"
    )
    master_audio = os.path.join(WORK_DIR, "master_audio.mp3")
    subprocess.run(
        [
            ffmpeg, "-y", *inputs,
            "-filter_complex", ";".join(filters),
            "-map", "[outa]", "-t", f"{total_sec:.2f}",
            "-c:a", "libmp3lame", "-b:a", "192k", master_audio,
        ],
        check=True,
    )

    subprocess.run(
        [
            ffmpeg, "-y", "-i", video_only, "-i", master_audio,
            "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", OUT_MP4,
        ],
        check=True,
    )
    print(f"FINAL DEMO VIDEO READY ({total_sec:.2f}s): {OUT_MP4}", flush=True)


if __name__ == "__main__":
    main()
