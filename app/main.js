// Mimik (Arbeitsname) – Hauptprozess: schwebendes Kopf-Fenster, Regler-Fenster, lokale Schnittstelle
// TARS & Schrubbi, 23.12.2026
const { app, BrowserWindow, ipcMain, screen, Menu, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');

const WURZEL = path.join(__dirname, '..');
const DATEN = path.join(WURZEL, 'daten');
const EINST = path.join(DATEN, 'einstellungen.json');
const PORT = 4370;
const TEST = !!process.env.MIMIK_TEST;   // unsichtbarer Selbsttest: macht Bilder nach daten/test_*.png

fs.mkdirSync(DATEN, { recursive: true });
// Nie ein Fehlerfenster in den Vordergrund: Fehler nur ins Log (daten/fehler.log)
const fehlerLog = (t) => { try { fs.appendFileSync(path.join(DATEN, 'fehler.log'), `[${new Date().toLocaleString('de-DE')}] ${t}\n`); } catch { /* egal */ } };
process.on('uncaughtException', (e) => fehlerLog('Fehler: ' + (e && e.stack || e)));
// Nur eine Mimik gleichzeitig: ein zweiter Start holt die laufende nach vorn und beendet sich still
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.on('second-instance', () => { if (kopf) { kopf.show(); kopf.focus(); } });
let einst = { x: undefined, y: undefined, breite: 420, hoehe: 520, vordergrund: true, kopf: path.join(WURZEL, 'koepfe', 'mensch01.glb') };
try { Object.assign(einst, JSON.parse(fs.readFileSync(EINST, 'utf8'))); } catch { /* erster Start */ }
const speichern = () => { try { fs.writeFileSync(EINST, JSON.stringify(einst, null, 1)); } catch { /* egal */ } };

let kopf = null, regler = null;
let letzterZustand = { ausdruecke: {}, denken: false };

function kopfFenster() {
  kopf = new BrowserWindow({
    x: einst.x, y: einst.y, width: einst.breite, height: einst.hoehe,
    transparent: true, frame: false, hasShadow: false, resizable: true, skipTaskbar: false,
    alwaysOnTop: einst.vordergrund, show: !TEST, backgroundColor: '#00000000', title: 'Mimik',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, backgroundThrottling: false },
  });
  kopf.loadFile(path.join(__dirname, 'kopf.html'));
  if (TEST && process.env.MIMIK_TEST !== '2') selbsttest();
  if (TEST) kopf.webContents.on('console-message', (e) => fehlerLog('[kopf] ' + e.message));
  const merken = () => { const b = kopf.getBounds(); Object.assign(einst, { x: b.x, y: b.y, breite: b.width, hoehe: b.height }); speichern(); };
  kopf.on('moved', merken); kopf.on('resized', merken);
  kopf.on('closed', () => { kopf = null; app.quit(); });
  // Augen folgen der Maus: Mausposition relativ zur Fenstermitte (-1..1)
  setInterval(() => {
    if (!kopf) return;
    const m = screen.getCursorScreenPoint(), b = kopf.getBounds();
    const mx = (m.x - (b.x + b.width / 2)) / (b.width / 2), my = (m.y - (b.y + b.height * 0.35)) / (b.height / 2);
    kopf.webContents.send('maus', { x: mx, y: my });
  }, 50);
}

function selbsttest() {
  const log = fs.createWriteStream(path.join(DATEN, 'test.log'));
  kopf.webContents.on('console-message', (e) => log.write(`[${e.level}] ${e.message}\n`));
  const schritte = [
    [7000, 'neutral', { neutral: true }], [9000, 'freude', { ausdruecke: { freude: 1 } }],
    [11000, 'wut', { neutral: true, ausdruecke: { wut: 1 } }], [13000, 'trauer', { neutral: true, ausdruecke: { trauer: 1 } }],
    [15000, 'ueberraschung', { neutral: true, ausdruecke: { ueberraschung: 1 } }], [17000, 'denken', { neutral: true, ausdruecke: { grinsen: 0.6 }, denken: true }],
  ];
  for (const [ms, name, b] of schritte) {
    setTimeout(() => anKopf(b), ms - 1500);
    // verstecktes Fenster liefert beim ersten Abfotografieren das vorige Bild -> zweimal, das zweite behalten
    setTimeout(() => kopf.webContents.capturePage().then(() => new Promise((r) => setTimeout(r, 300))).then(() => kopf.webContents.capturePage()).then((img) => fs.writeFileSync(path.join(DATEN, `test_${name}.png`), img.toPNG())), ms);
  }
  setTimeout(() => { log.end(); app.quit(); }, 19000);
}

function reglerFenster() {
  if (regler) { regler.focus(); return; }
  regler = new BrowserWindow({ width: 360, height: 640, title: 'Mimik – Regler', autoHideMenuBar: true, backgroundColor: '#2a0f17',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true } });
  regler.loadFile(path.join(__dirname, 'regler.html'));
  regler.on('closed', () => { regler = null; });
}

function anKopf(befehl) {
  if (befehl.ausdruecke) Object.assign(letzterZustand.ausdruecke, befehl.ausdruecke);
  if (typeof befehl.denken === 'boolean') letzterZustand.denken = befehl.denken;
  if (kopf) kopf.webContents.send('befehl', befehl);
}

function menue() {
  return Menu.buildFromTemplate([
    { label: 'Regler öffnen', click: reglerFenster },
    { label: 'Immer im Vordergrund', type: 'checkbox', checked: einst.vordergrund, click: (m) => { einst.vordergrund = m.checked; kopf.setAlwaysOnTop(m.checked); speichern(); } },
    { label: 'Kopf laden …', click: async () => {
      const r = await dialog.showOpenDialog(kopf, { title: 'Kopf wählen', defaultPath: path.join(WURZEL, 'koepfe'), filters: [{ name: 'Köpfe (VRM, glTF)', extensions: ['vrm', 'glb', 'gltf'] }], properties: ['openFile'] });
      if (!r.canceled && r.filePaths[0]) { einst.kopf = r.filePaths[0]; speichern(); kopf.webContents.send('kopf', einst.kopf); }
    } },
    { type: 'separator' },
    { label: 'Beenden', click: () => app.quit() },
  ]);
}

ipcMain.handle('einstellungen', () => ({ kopf: process.env.MIMIK_KOPF || einst.kopf, port: PORT }));   // MIMIK_KOPF = Testkopf vorgeben
ipcMain.on('befehl', (_, b) => anKopf(b));
ipcMain.on('menue', () => menue().popup({ window: kopf }));
ipcMain.on('regler', reglerFenster);

// ---------- lokale Schnittstelle (nur 127.0.0.1) ----------
// POST /ausdruck  {"freude":0.7,...,"dauer":0.4,"halten":25,"neutral":true}  Ausdrücke 0..1, dauer = Überblendung (s),
//                  halten = nach x s abklingen, neutral = vorher alles zurück
// POST /zustand   {"denken":true}                          Denk-Gesicht an/aus
// POST /neutral                                            alles zurück
// GET  /status                                             aktueller Zustand
http.createServer((anf, ant) => {
  const sende = (code, obj) => { ant.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); ant.end(JSON.stringify(obj)); };
  if (anf.method === 'GET' && anf.url === '/status') return sende(200, letzterZustand);
  if (anf.method !== 'POST') return sende(404, { fehler: 'unbekannt' });
  const teile = []; let groesse = 0;
  anf.on('data', d => { groesse += d.length; if (groesse < 20000) teile.push(d); });
  anf.on('end', () => {
    let j = {};
    try { j = teile.length ? JSON.parse(Buffer.concat(teile).toString('utf8')) : {}; } catch { return sende(400, { fehler: 'kein JSON' }); }
    if (anf.url === '/ausdruck') {
      const dauer = Number(j.dauer) > 0 ? Number(j.dauer) : 0.4;
      const halten = Number(j.halten) > 0 ? Number(j.halten) : 0;     // nach x Sekunden von selbst abklingen
      const neutral = j.neutral === true;                              // vorher alles zurücksetzen
      for (const k of ['dauer', 'halten', 'neutral']) delete j[k];
      const ausdruecke = {};
      for (const [k, v] of Object.entries(j)) if (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)))) ausdruecke[k.toLowerCase()] = Math.max(0, Math.min(1, Number(v)));
      if (neutral) letzterZustand.ausdruecke = {};
      anKopf({ ausdruecke, dauer, halten, neutral }); return sende(200, { ok: true });
    }
    if (TEST && anf.url === '/foto' && kopf) {   // nur im Testmodus: Bild nach daten/<name>.png
      const ziel = path.join(DATEN, String(j.name || 'foto').replace(/[^\w-]/g, '') + '.png');
      return kopf.webContents.capturePage().then(() => new Promise((r) => setTimeout(r, 300))).then(() => kopf.webContents.capturePage())
        .then((img) => { fs.writeFileSync(ziel, img.toPNG()); sende(200, { ok: true, datei: ziel }); });
    }
    if (anf.url === '/zustand') { anKopf({ denken: !!j.denken }); return sende(200, { ok: true }); }
    if (anf.url === '/neutral') { letzterZustand.ausdruecke = {}; anKopf({ neutral: true }); return sende(200, { ok: true }); }
    sende(404, { fehler: 'unbekannt' });
  });
}).on('error', (e) => fehlerLog('Schnittstelle ' + PORT + ': ' + e.message)).listen(PORT, '127.0.0.1');

app.whenReady().then(kopfFenster);
app.on('window-all-closed', () => app.quit());
