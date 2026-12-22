import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const API_KEY = process.env.ELEVENLABS_API_KEY || '';
const VOICE_ID = 'TX3LPaxmHKxFdv7VOQHJ'; // Liam — energetic, expressive storyteller

// Single-take v11 script following MindMerge_Demo_Video_Guide_and_Script_v11.docx
// Stability 0.35, Style 0.65, '!' only on the 4 peak lines.
const FULL_SCRIPT = `Friday night. Chloe is buying concert tickets. One hundred and eighty pounds. She taps Pay... and the bank is slow.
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
Different minds. One intent.`;

const outDir = path.resolve('jitter/voices');
fs.mkdirSync(outDir, { recursive: true });
const rawPath = path.join(outDir, 'v11-full-voiceover-raw.mp3');
const masterPath = path.join(outDir, 'v11-master-voiceover.mp3');

console.log('Generating single-take v11 voiceover via ElevenLabs...');
const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}`, {
  method: 'POST',
  headers: {
    'xi-api-key': API_KEY,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    text: FULL_SCRIPT,
    model_id: 'eleven_multilingual_v2',
    voice_settings: {
      stability: 0.35,
      similarity_boost: 0.75,
      style: 0.65,
      use_speaker_boost: true,
    },
  }),
});

if (!res.ok) {
  const err = await res.text();
  throw new Error(`ElevenLabs failed (${res.status}): ${err}`);
}

const buf = Buffer.from(await res.arrayBuffer());
fs.writeFileSync(rawPath, buf);
console.log(`Saved raw voiceover (${buf.length} bytes) -> ${rawPath}`);

const ffmpeg = execFileSync('python', ['-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'], {
  encoding: 'utf8',
}).trim();

console.log('Normalizing audio to -14 LUFS, -1 dB peaks...');
execFileSync(
  ffmpeg,
  [
    '-y',
    '-i',
    rawPath,
    '-af',
    'loudnorm=I=-14:TP=-1:LRA=11',
    '-c:a',
    'libmp3lame',
    '-b:a',
    '192k',
    masterPath,
  ],
  { stdio: 'inherit' },
);

console.log(`Mastered voiceover ready -> ${masterPath}`);
