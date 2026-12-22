import asyncio
import os
import subprocess
import edge_tts
import imageio_ffmpeg

SCRIPT = """Friday night. Chloe is buying concert tickets. One hundred and eighty pounds. She taps Pay... and the bank is slow.
The app says: payment failed, try again. So she does...
Two payments. Three hundred and sixty pounds.
Nobody was careless. Same story. Four readers. Four different pictures.

This isn't one bad Friday. It happens on software teams every single week. And now AI coding agents read those same stories... and build them in minutes.
AI doesn't fix the misunderstanding... It ships it faster!

Teams already trust planning poker: everyone sizes privately, then reveals. MindMerge does that for meaning. Only risky stories get a short intent alignment, before estimation. After coding, the agent's tests are checked against what the team agreed.

Let's rewind to Monday, inside Jira. Nine simple rules score every story. Chloe's checkout story scores thirteen, and MindMerge shows exactly why. Low-risk stories? Skip, with a reason.

It finds past bugs linked to this story. AI suggests a gap the rules can't see, but Sarah decides. One question matters most: the bank doesn't reply in ten seconds. What should happen?

Sarah, James and Olivia answer privately, before anyone discusses it. The AI coding agent joins through Atlassian MCP, and answers too. Like a teammate.

And then... the reveal.
One story... three different outcomes. Sarah expects pending. Olivia would retry the same payment. James and the agent expect failure... and a new charge.
That's Friday night. Caught on Monday morning.

The agent wants to start coding. MindMerge says: not aligned yet. So the agent doesn't guess... It asks!

Sarah settles it: a timeout means pending. Never a second charge. She approves version one, saved to the Jira story. Now the team estimates the right thing.

The agent reads version one, writes its tests, and reports them back to MindMerge.

Two contradictions... Caught. A timeout marked failed. A retry that charges again. The agent fixes them. Re-checks... Zero!
One case still needs a human, and MindMerge says so. It checks what the tests expect, not the code itself.

For the Atlassian MCP bonus: MindMerge gives any coding agent five tools through the Atlassian MCP server. Every call uses the person's own Jira permissions. Judges can connect their own agent in three steps.
In Rovo, anyone can start an alignment, or check its result.
Built natively on Forge. AI runs on Forge, and no data leaves Atlassian. Over three thousand three hundred automated tests.

Same Friday. Same slow bank. This time the agreed behaviour says: pending, never twice... Chloe pays once.

What you can install today: risk scoring with AI suggestions, private intent alignments, versioned agreements saved to Jira, five MCP tools, a Rovo agent, and Test Check. Try it yourself in the MindMerge Challenge: sixty seconds, no setup.

What's next? A pilot with real teams in January. Then the Marketplace. Then Bitbucket pull requests, Confluence requirements and incidents, all checked against what the team agreed.

Here's our vision... AI is writing more of our software every day. But speed is useless if we build the wrong thing.
MindMerge makes sure every team, and every AI agent, starts from one shared intent... before a single line of code is written!

Thank you to Atlassian and the Forge, Rovo and Teamwork Graph teams for Codegeist twenty twenty-six, to Devpost, and to the judges for your time. From Shilpa, Emmanuel and Charvi: thank you for the chance to build this.

Building faster matters. Building the right thing matters more...
Different minds. One intent."""

VOICE = "en-US-BrianMultilingualNeural"
OUT_DIR = os.path.abspath("jitter/voices")
os.makedirs(OUT_DIR, exist_ok=True)
RAW_MP3 = os.path.join(OUT_DIR, "v11-full-voiceover-raw.mp3")
MASTER_MP3 = os.path.join(OUT_DIR, "v11-master-voiceover.mp3")


async def main():
    communicate = edge_tts.Communicate(SCRIPT, VOICE, rate="+6%", pitch="+2Hz")
    await communicate.save(RAW_MP3)
    print(f"Saved raw Edge TTS -> {RAW_MP3}")

    ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    subprocess.run(
        [
            ffmpeg,
            "-y",
            "-i",
            RAW_MP3,
            "-af",
            "loudnorm=I=-14:TP=-1:LRA=11",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "192k",
            MASTER_MP3,
        ],
        check=True,
    )
    print(f"Mastered voiceover -> {MASTER_MP3}")


asyncio.run(main())
