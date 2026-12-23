# Mimik (Arbeitsname)

> ⚠️ **Ungetestet** – frühe Entwicklungsversion. Bisher nur automatisch im versteckten Fenster geprüft, noch nicht im echten Einsatz.
> ⚠️ **Untested** – early development build, only verified by automated hidden-window tests so far.

**English:** A floating 3D head on your desktop for AI personalities who want a face and/or more expression. Load any VRM or ARKit-blendshape glTF head,
drive expressions through a tiny local HTTP API (`127.0.0.1:4370`), or let a Claude Code hook set the face from the assistant's replies.

Ein schwebender 3D-Kopf auf dem Desktop, für künstliche Persönlichkeiten, die ein Gesicht und/oder mehr Ausdruck möchten.
Von TARS & Schrubbi, gestartet am 23.12.2026.

## Installieren (Windows)
```
npm install
node node_modules/electron/install.js   (falls npm das Electron-Programm nicht selbst geladen hat)
npm start
```

## Starten
- Doppelklick auf **`Mimik starten.vbs`** (ohne Konsolenfenster)
- Maus über den Kopf → oben erscheint die Leiste: ziehen zum Verschieben, **Regler** zum Ausprobieren, **☰** für das Menü
  (Immer im Vordergrund, anderen Kopf laden, Beenden). Rechtsklick öffnet auch das Menü.
- Fenstergröße und Position werden gemerkt (`daten\einstellungen.json`).

## Schnittstelle (nur dieser Rechner, Port 4370)
| Aufruf | Wirkung |
|---|---|
| `POST /ausdruck {"freude":0.7,"dauer":0.4}` | Ausdrücke 0–1 setzen, `dauer` = Überblendung in Sekunden |
| `POST /zustand {"denken":true}` | Denk-Gesicht an/aus (Kopf schief, Blick nach oben) |
| `POST /neutral` | alles zurück |
| `GET /status` | aktueller Zustand |

Ausdrücke: `freude`, `wut`, `trauer`, `entspannt`, `ueberraschung` und Mischungen `grinsen`, `laecheln`, `schalk`, `sorge`,
`aerger`, `muede` – oder direkt VRM-Namen (`happy`, `angry`, `sad`, `relaxed`, `surprised`, `aa`, `ih`, `ou`, `ee`, `oh` …).

## Köpfe
- **glTF/GLB mit ARKit-Formen** (Standard: `koepfe\mensch01.glb`, realistischer Mensch aus MPFB/MakeHuman, CC0).
  Gefühle werden in ARKit-Formen übersetzt (Freude = mouthSmile + cheekSquint + eyeSquint …), Blinzeln/Blick ebenso.
  Neu bauen: `blender -b -P werkzeug\bau_mensch.py -- --name mensch02 [--frau]` (braucht MPFB + Asset-Pakete in Blender).
- **VRM** (0.x und 1.0), z. B. aus VRoid Studio – Testkopf `Seed-san.vrm` (Anime-Stil).
Ablage: `koepfe\`, wechseln über Menü › Kopf laden.

## Selbsttest (unsichtbar)
`set MIMIK_TEST=1` und starten → Bilder `daten\test_*.png`, Log `daten\test.log`.

## Lizenzen
- Code: MIT
- Kopf **mensch01**: MakeHuman/MPFB-Kernassets inkl. faceunits01/visemes01 – CC0
- Testkopf **Seed-san** © VirtualCast, Inc. – [VRM Public License 1.0](https://vrm.dev/en/licenses/1.0/index)
  (Quelle: github.com/vrm-c/vrm-specification/samples)
- three.js (MIT), @pixiv/three-vrm (MIT), Electron (MIT)

## Eine KI steuert das Gesicht (Claude-Code-Hook)
In `~/.claude/settings.json` unter `hooks` eintragen (Pfad anpassen):
```json
"UserPromptSubmit": [{ "hooks": [{ "type": "command", "command": "node <pfad>/hook/mimik-hook.js denken", "timeout": 5 }] }],
"Stop":             [{ "hooks": [{ "type": "command", "command": "node <pfad>/hook/mimik-hook.js antwort", "timeout": 5 }] }]
```
- `hook\mimik-hook.js denken` (UserPromptSubmit): du schreibst → Kopf denkt nach
- `hook\mimik-hook.js antwort` (Stop): Denken aus + Ausdruck aus meiner letzten Antwort, klingt nach 25 s ab
- Ausdruck: Markierung `[[GESICHT:freude 0.7, schalk 0.3]]` (wird nicht vorgelesen) – sonst geschätzt aus Emojis
  (😄 Grinsen, 😂 Freude, 😏 Schalk, 😬 Sorge, 🥹 gerührt, 😢 Trauer, 😠 Ärger, 😮 Überraschung …) und Stichworten
- Läuft die App nicht, kostet der Hook ~0,1 s und tut nichts.
- Nur eine Mimik gleichzeitig; Fehler landen in `daten\fehler.log`, nie als Fenster.
