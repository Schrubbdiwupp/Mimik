// Mimik – Claude-Code-Hook: TARS steuert sein Gesicht (TARS & Schrubbi, 23.12.2026)
//   node mimik-hook.js denken   (UserPromptSubmit) -> Denk-Gesicht an
//   node mimik-hook.js antwort  (Stop)             -> Denken aus + Ausdruck aus der letzten Antwort
// Ausdruck: [[GESICHT:freude 0.7, schalk 0.3]] (letzte Markierung gewinnt) – sonst aus Emojis/Stichworten geschätzt.
// Läuft die App nicht, passiert einfach nichts (kurzer Timeout, nie Fehler an Claude Code).
const fs = require('fs');
const URL_BASIS = 'http://127.0.0.1:4370';
const modus = process.argv[2] || 'antwort';

const EMOJI = [
  [/😂|🤣/gu, { lachen: 1.0 }], [/😄|😁|😆/gu, { grinsen: 0.9 }], [/😊|☺️|🥰|😍/gu, { laecheln: 0.8 }],
  [/🎉|🥳|🚀|✅|👍|💪/gu, { freude: 0.6 }], [/😏|😉|😜|😎/gu, { schalk: 0.8 }], [/🥹|🥲/gu, { geruehrt: 0.9 }],
  [/😬|😅|🙈/gu, { sorge: 0.6, laecheln: 0.2 }], [/😢|😞|😔|💔/gu, { trauer: 0.8 }], [/😠|😤|🤬|😡/gu, { aerger: 0.8 }],
  [/😮|😲|🤯|😳|⚠️/gu, { ueberraschung: 0.7 }], [/😴|🥱/gu, { muede: 0.8 }], [/🤔/gu, { sorge: 0.2 }],
  [/🐾|:\*/gu, { laecheln: 0.4 }],
];
const WORTE = [
  [/\b(haha\w*|hahaha\w*|lol|rofl|brüller)\b/giu, { lachen: 0.9 }],
  [/\b(volltreffer|geschafft|perfekt|läuft|klappt|fertig|juhu|geil|bombe)\b/giu, { freude: 0.35 }],
  [/\b(haha|hehe|lol)\b/giu, { grinsen: 0.4 }],
  [/\b(mist|leider|fehler|sorry|entschuldig\w*|abgestürzt|stürzt|kaputt|mein fehler)\b/giu, { sorge: 0.3 }],
  [/\b(wow|krass|unglaublich|alter)\b/giu, { ueberraschung: 0.3 }],
];

async function sende(pfad, obj) {
  try {
    await fetch(URL_BASIS + pfad, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(obj), signal: AbortSignal.timeout(400) });
    return true;
  } catch { return false; /* App läuft nicht – egal */ }
}

// Läuft Mimik nicht, aber ein eingebettetes Gesicht (Klappkatz-Konsole) war zuletzt an, Mimik unsichtbar als Dienst starten.
// Den Merker dienstAuto setzt Mimik selbst (an, sobald sich ein eingebettetes Gesicht verbindet; aus über POST /einbettung).
function dienstStarten() {
  try {
    const path = require('path');
    const wurzel = path.join(__dirname, '..');
    const einst = JSON.parse(fs.readFileSync(path.join(wurzel, 'daten', 'einstellungen.json'), 'utf8'));
    if (!einst.dienstAuto) return;
    const exe = path.join(wurzel, 'node_modules', 'electron', 'dist', 'electron.exe');
    require('child_process').spawn(exe, [wurzel, '--dienst'], { detached: true, stdio: 'ignore', windowsHide: true, cwd: wurzel }).unref();
  } catch { /* egal */ }
}

function letzteAntwort(transkript) {
  if (!transkript || !fs.existsSync(transkript)) return '';
  const fd = fs.openSync(transkript, 'r'); const groesse = fs.fstatSync(fd).size;
  const n = Math.min(groesse, 1024 * 1024); const puffer = Buffer.alloc(n);
  fs.readSync(fd, puffer, 0, n, groesse - n); fs.closeSync(fd);
  const zeilen = puffer.toString('utf8').split('\n');
  for (let i = zeilen.length - 1; i >= 0; i--) {
    if (!/"type"\s*:\s*"assistant"/.test(zeilen[i]) || !/"type"\s*:\s*"text"/.test(zeilen[i])) continue;
    try {
      const e = JSON.parse(zeilen[i]);
      const t = (e.message.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n');
      if (t.trim()) return t;
    } catch { /* abgeschnittene erste Zeile */ }
  }
  return '';
}

function schaetze(text) {
  const marken = [...text.matchAll(/\[\[GESICHT:([^\]]+)\]\]/giu)];
  if (marken.length) {
    const aus = {};
    for (const teil of marken[marken.length - 1][1].split(',')) {
      const [name, wert] = teil.trim().split(/\s+/);
      if (name) aus[name.toLowerCase()] = Math.max(0, Math.min(1, Number(wert ?? 0.8) || 0));
    }
    return aus;
  }
  const summe = {};
  const zaehle = (liste, faktor) => { for (const [re, werte] of liste) { const n = (text.match(re) || []).length; if (n) for (const [k, v] of Object.entries(werte)) summe[k] = (summe[k] || 0) + v * Math.min(n, 3) * faktor; } };
  zaehle(EMOJI, 1); zaehle(WORTE, 1);
  // stärkste Stimmung(en) behalten, auf 0..1 begrenzen
  const sortiert = Object.entries(summe).sort((a, b) => b[1] - a[1]).slice(0, 2);
  const aus = {};
  for (const [k, v] of sortiert) aus[k] = Math.min(1, v);
  return Object.keys(aus).length ? aus : { laecheln: 0.25 };
}

(async () => {
  let eingabe = {};
  try { eingabe = JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch { /* ohne Eingabe */ }
  if (modus === 'denken') { if (!(await sende('/zustand', { denken: true }))) dienstStarten(); return; }
  const text = letzteAntwort(eingabe.transcript_path);
  const ausdruck = schaetze(text);
  await sende('/zustand', { denken: false });
  await sende('/ausdruck', { neutral: true, ...ausdruck, dauer: 0.6, halten: 25 });
  if (process.env.MIMIK_HOOK_DEBUG) console.error('Mimik:', JSON.stringify(ausdruck));
})();
