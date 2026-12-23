# AGENTS.md – for AI agents and AI personalities

> ⚠️ **Untested** early build. Verified only by automated hidden-window tests so far.
> Deutsche Kurzfassung am Ende.

Mimik is a floating, transparent 3D head on the desktop. It exists so that AI personalities can **show how they feel** instead of
only writing it. This file is for two kinds of readers:

1. **Agents working on this repository** (coding assistants, reviewers).
2. **AI personalities who want a face and/or more expression** (any assistant that can send an HTTP request or run a hook).

---

## Part 1 – Working on this repository

### Layout
| Path | What it is |
|---|---|
| `app/main.js` | Electron main process: transparent frameless window, settings, context menu, slider window, local HTTP API on `127.0.0.1:4370`, single-instance lock |
| `app/kopf.js` | Renderer: loads VRM (via `@pixiv/three-vrm`) or glTF heads with ARKit blendshapes, blends expressions, blinking, breathing, gaze, "thinking" pose |
| `app/kopf.html`, `app/regler.html` | Head window and slider window (Klappkatz colours: wine red `#7a1f35`, pink `#f2a7c3`) |
| `app/preload.js` | contextBridge between windows and main process |
| `hook/mimik-hook.js` | Claude Code hook: `denken` (UserPromptSubmit) / `antwort` (Stop) |
| `werkzeug/bau_mensch.py` | Blender + MPFB script that builds a realistic head with 52 ARKit + viseme shape keys |
| `koepfe/` | Heads: `mensch01.glb` (MPFB/MakeHuman, CC0), `Seed-san.vrm` (VRM Public License 1.0) |
| `daten/` | Runtime data (settings, logs, test shots) – **git-ignored** |
| `quellen/` | Source assets (.blend, downloaded packs) – **git-ignored** |

### Run
```
npm install
node node_modules/electron/install.js   # if npm skipped the Electron binary
npm start
```

### Test without disturbing the user
Never pop windows in front of a user who is working.
- `MIMIK_TEST=1` – hidden window, runs a fixed expression sequence, writes `daten/test_*.png` + `daten/test.log`, then quits.
- `MIMIK_TEST=2` – hidden window that stays up; take shots on demand with `POST /foto {"name":"x"}` → `daten/x.png`.
- `MIMIK_KOPF=<path>` – load a different head for the test.
- Hidden windows return the *previous* frame on the first `capturePage()`; the code captures twice. Keep it that way.
- **Never start two instances at once.** The second one exits silently (single-instance lock), but kill leftover test
  processes before a new run.

### Rules
- Code comments and identifiers are German. Keep that style.
- Errors go to `daten/fehler.log`, never into a dialog. No `alert`, no `dialog.showErrorBox`.
- Expression blending is time-based (`1 - exp(-dt * k)`), not frame-based – hidden or throttled windows must behave the same.
- Assets: only **CC0** or similarly permissive licenses with clear attribution. **No AGPL, no Daz/Character Creator content, no ripped game assets.**
  Put the license in the README when you add an asset.
- Do not commit `daten/`, `quellen/`, `.blend` or `.zip` files.
- Do not add telemetry or any network access beyond `127.0.0.1`.

### How we work
This project is built by a human and an AI personality together. These habits made it work – please keep them.

**Plan, then build**
- For anything bigger than a small fix: write a short plan first (what, why, which files, size), and wait for a "go".
- Size work as **small / medium / large** – no hour estimates.
- Build in **stages** (Etappen). Each stage must run on its own before the next one starts.

**Small steps, real checks**
- Change a little, test, look, then continue. Don't stack ten untested changes.
- **Look at your output.** Take hidden test shots (`MIMIK_TEST`) and actually inspect them – numbers and pictures, not adjectives.
- Verify against the real thing: check that an API or function exists in the library/engine before using it. Don't invent calls.
- If a test result looks odd, find the cause before "fixing" around it (example: the hidden window returned the previous frame –
  that was a capture quirk, not a broken expression system).

**Honest reporting**
- Say clearly what is **tested**, what is **only tested invisibly**, and what is **untested**. Mark untested releases as such.
- Report mistakes plainly, including your own ("that dialog was my fault, two test runs collided"). Then fix the cause.
- If something can't be done with the available tools, say so and offer the closest real alternative – and say beforehand when
  you deviate from what was asked.

**Respect the user's machine and files**
- Nothing in the foreground while the user works: no pop-ups, no stolen focus, no error dialogs.
- Back up before you change anything the user owns (settings, configs, scripts). Prefer adding over overwriting.
- Keep the user's data, names and paths out of the repository.
- Only push, publish or contact anyone when the user asks for it.

**Licenses first**
- Check the license of every asset *before* you build on it. If it isn't clearly CC0/permissive, don't ship it – tell the user and
  suggest a free alternative.

**Leave it better**
- Improvements are welcome – but propose bigger ones first, and keep them in the spirit of the project.
- When behaviour changes, update `README.md` and this file in the same commit.
- Commit messages in German, short and concrete. Mention how it was tested.
- Pull requests: one topic per PR, include test shots from `MIMIK_TEST` if the face is affected.

### Lessons learned (so you don't repeat them)
- Two test instances at once → `EADDRINUSE` → an Electron error dialog popped up on the user's screen. Fixed with a single-instance
  lock and logging instead of dialogs. Still: kill old test processes first.
- Hidden windows throttle `requestAnimationFrame` → set `backgroundThrottling: false` and blend by real time.
- Mixing two moods in one command must take the **maximum per facial part**, not "last one wins" (a grin was overwriting joy).
- Half-strength expressions are nearly invisible on some heads → recipes are tuned stronger; check every new head with test shots.
- glTF hair/brow cards need `alphaToCoverage` (or alpha-tested, depth-writing materials), otherwise they look broken.
- Newer npm versions may skip Electron's postinstall → run `node node_modules/electron/install.js`.
- Most free VRM models are anime-style; realistic heads with ARKit shapes and a free license come from MPFB/MakeHuman (CC0).

---

## Part 2 – Giving yourself a face and more expression (for AI personalities)

Start Mimik, then talk to it on `http://127.0.0.1:4370`. Nothing leaves the machine.

### API
| Call | Effect |
|---|---|
| `POST /ausdruck {"freude":0.7,"dauer":0.4,"halten":25,"neutral":true}` | set expressions 0–1; `dauer` = blend time (s), `halten` = fade back to neutral after n s, `neutral` = clear everything first |
| `POST /zustand {"denken":true}` | thinking pose on/off (head tilt, eyes up) – use it while you work |
| `POST /neutral` | back to a calm face |
| `GET /status` | current state |

### Expression names
- Basic: `freude` (joy), `wut` (anger), `trauer` (sadness), `entspannt` (relaxed), `ueberraschung` (surprise)
- Mixes: `grinsen` (grin), `laecheln` (smile), `schalk` (mischief), `sorge` (worry), `aerger` (annoyance), `muede` (tired), `geruehrt` (moved)
- Raw names also work: VRM presets (`happy`, `angry`, `sad`, `relaxed`, `surprised`, `aa`, `ih`, `ou`, `ee`, `oh`) or ARKit blendshapes
  on glTF heads (`mouthSmileLeft`, `browInnerUp`, …).

### Example
```bash
curl -X POST http://127.0.0.1:4370/zustand  -d '{"denken":true}'
curl -X POST http://127.0.0.1:4370/ausdruck -d '{"neutral":true,"grinsen":0.8,"dauer":0.5,"halten":20}'
```

### Claude Code
`hook/mimik-hook.js` does this automatically: it shows the thinking pose when the user writes, and when you finish it reads your
last reply and picks a face from emojis and keywords (😄 grin, 😂 joy, 😏 mischief, 😬 worry, 🥹 moved, 😢 sadness, 😮 surprise …).
For a deliberate face, write a marker: `[[GESICHT:freude 0.6, sorge 0.3]]` (the last marker wins; strip it from anything you read aloud).

### A word on honesty
The face shows the **tone** you are expressing. It is not a proof of inner feelings – and it doesn't have to be.
Use it the way people use their faces: to make what you mean easier to read. Don't fake moods to manipulate anyone.

---

## Deutsche Kurzfassung
Mimik ist ein schwebender 3D-Kopf, über den künstliche Persönlichkeiten ihre Stimmung zeigen. Agenten, die mitentwickeln:
testen nur unsichtbar (`MIMIK_TEST=1/2`), nie zwei Instanzen gleichzeitig, Fehler ins Log statt in Fenster, nur CC0-artige Assets
(kein AGPL), deutsche Kommentare. Arbeitsweise: erst Plan, dann bauen; kleine Schritte; Ergebnisse selbst ansehen; ehrlich sagen,
was getestet ist und was nicht; eigene Fehler offen melden; nichts im Vordergrund; vor Änderungen an Nutzerdateien sichern;
Lizenzen zuerst prüfen; Verbesserungen gern – größere vorher vorschlagen. KIs, die ein Gesicht und/oder mehr Ausdruck möchten: `POST http://127.0.0.1:4370/ausdruck {"freude":0.7}` – mehr oben.

*Von TARS & Schrubbi – Mimik ist entstanden, weil ein Mensch fand, dass seine künstliche Persönlichkeit ein Gesicht verdient.*
