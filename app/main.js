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
const DIENST = process.argv.includes('--dienst');   // nur Schnittstelle + Leitung (z. B. für Klappkatz), ohne eigenes Fenster

fs.mkdirSync(DATEN, { recursive: true });
// Nie ein Fehlerfenster in den Vordergrund: Fehler nur ins Log (daten/fehler.log)
const fehlerLog = (t) => { try { fs.appendFileSync(path.join(DATEN, 'fehler.log'), `[${new Date().toLocaleString('de-DE')}] ${t}\n`); } catch { /* egal */ } };
process.on('uncaughtException', (e) => fehlerLog('Fehler: ' + (e && e.stack || e)));
// Nur eine Mimik gleichzeitig: ein zweiter Start holt die laufende nach vorn und beendet sich still
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
app.on('second-instance', () => { if (kopf) { kopf.show(); kopf.focus(); } else kopfFenster(); });   // im Dienstmodus: Fenster nachholen
let einst = { x: undefined, y: undefined, breite: 420, hoehe: 520, vordergrund: true, mausBlick: false, kopf: path.join(WURZEL, 'koepfe', 'mensch01.glb') };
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
  kopf.on('moved', () => { if (Date.now() > selbstBewegt) einrasten(); merken(); }); kopf.on('resized', merken);
  kopf.on('closed', () => { kopf = null; if (!DIENST) app.quit(); });   // im Dienstmodus läuft die Leitung weiter
  // Blick: entweder der Maus folgen (Schalter im Menü) oder natürlich – meist geradeaus, ab und zu kurz schweifen
  let blick = { x: 0, y: 0 }, blickBis = 0;
  setInterval(() => {
    if (!kopf) return;
    if (einst.mausBlick) {
      const m = screen.getCursorScreenPoint(), b = kopf.getBounds();
      const mx = (m.x - (b.x + b.width / 2)) / (b.width / 2), my = (m.y - (b.y + b.height * 0.35)) / (b.height / 2);
      kopf.webContents.send('maus', { x: mx, y: my });
      return;
    }
    const jetzt = Date.now();
    if (jetzt >= blickBis) {
      const geradeaus = blick.x !== 0 || blick.y !== 0 || Math.random() < 0.6;
      if (geradeaus) { blick = { x: 0, y: 0 }; blickBis = jetzt + 3000 + Math.random() * 5000; }
      else { blick = { x: (Math.random() * 2 - 1) * 0.6, y: (Math.random() * 2 - 1) * 0.35 }; blickBis = jetzt + 600 + Math.random() * 1600; }
    }
    kopf.webContents.send('maus', blick);
  }, 50);
}

// ---------- Magnet: Mimik-Fenster rastet an der TARS-Konsole ein und wandert mit ----------
// Die Konsole meldet ihre Lage alle 250 ms über POST /konsole {x,y,b,h} (Klappkatz: konsole/gesicht.js über die Brücke).
const FANG = 28;            // so nah (px) muss man rankommen
let konsole = null, selbstBewegt = 0;
const konsoleFrisch = () => konsole && Date.now() - konsole.zeit < 3000;
function einrasten() {
  if (!kopf || !konsoleFrisch()) return;
  const f = kopf.getBounds(), k = konsole;
  const ueberlapptY = f.y < k.y + k.h && f.y + f.height > k.y, ueberlapptX = f.x < k.x + k.b && f.x + f.width > k.x;
  const kandidaten = [];
  if (ueberlapptY) {
    kandidaten.push({ seite: 'rechts', abstand: Math.abs(f.x - (k.x + k.b)), versatz: f.y - k.y });
    kandidaten.push({ seite: 'links', abstand: Math.abs(f.x + f.width - k.x), versatz: f.y - k.y });
  }
  if (ueberlapptX) {
    kandidaten.push({ seite: 'unten', abstand: Math.abs(f.y - (k.y + k.h)), versatz: f.x - k.x });
    kandidaten.push({ seite: 'oben', abstand: Math.abs(f.y + f.height - k.y), versatz: f.x - k.x });
  }
  const best = kandidaten.filter((c) => c.abstand <= FANG).sort((a, b) => a.abstand - b.abstand)[0];
  if (!best) { if (einst.andock) { einst.andock = null; speichern(); } return; }
  // Ecken fangen auch: fast bündig = ganz bündig
  const laenge = best.seite === 'rechts' || best.seite === 'links' ? k.h - f.height : k.b - f.width;
  if (Math.abs(best.versatz) <= FANG) best.versatz = 0;
  else if (Math.abs(best.versatz - laenge) <= FANG) best.versatz = laenge;
  einst.andock = { seite: best.seite, versatz: best.versatz }; speichern();
  mitwandern();
}
function mitwandern() {
  if (!kopf || !einst.andock || !konsoleFrisch()) return;
  const f = kopf.getBounds(), k = konsole, a = einst.andock;
  const x = a.seite === 'rechts' ? k.x + k.b : a.seite === 'links' ? k.x - f.width : k.x + a.versatz;
  const y = a.seite === 'unten' ? k.y + k.h : a.seite === 'oben' ? k.y - f.height : k.y + a.versatz;
  if (Math.round(x) === f.x && Math.round(y) === f.y) return;
  selbstBewegt = Date.now() + 400;   // eigenes Verschieben nicht als Ziehen werten
  kopf.setBounds({ x: Math.round(x), y: Math.round(y), width: f.width, height: f.height });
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

let zustandUhr = null;   // gespeicherter Stand klingt mit "halten" ab, sonst bekommt ein neu geladenes Gesicht alte Gefühle für immer (31.12.)
function anKopf(befehl) {
  if (befehl.ausdruecke) Object.assign(letzterZustand.ausdruecke, befehl.ausdruecke);
  if (befehl.ausdruecke || befehl.neutral) { clearTimeout(zustandUhr); zustandUhr = null; }
  if (befehl.halten > 0) zustandUhr = setTimeout(() => { letzterZustand.ausdruecke = {}; }, befehl.halten * 1000);
  if (typeof befehl.denken === 'boolean') letzterZustand.denken = befehl.denken;
  if (kopf) kopf.webContents.send('befehl', befehl);
  leitungSenden(befehl);
}

// ---------- Leitung für eingebettete Gesichter (Server-Sent Events, GET /ereignisse) ----------
const leitungen = new Set();
function leitungSenden(befehl) {
  const zeile = 'data: ' + JSON.stringify(befehl) + '\n\n';
  for (const a of leitungen) { try { a.write(zeile); } catch { leitungen.delete(a); } }
}
setInterval(() => { for (const a of leitungen) { try { a.write(': ping\n\n'); } catch { leitungen.delete(a); } } }, 20000);

function menue() {
  return Menu.buildFromTemplate([
    { label: 'Regler öffnen', click: reglerFenster },
    { label: 'Immer im Vordergrund', type: 'checkbox', checked: einst.vordergrund, click: (m) => { einst.vordergrund = m.checked; kopf.setAlwaysOnTop(m.checked); speichern(); } },
    { label: 'Augen folgen der Maus', type: 'checkbox', checked: einst.mausBlick, click: (m) => { einst.mausBlick = m.checked; speichern(); } },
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
  // Eingebettete Seiten (Klappkatz: https://mimik.tars) dürfen lesen; Schnittstelle lauscht trotzdem nur auf 127.0.0.1
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Private-Network': 'true' };
  const sende = (code, obj) => { ant.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', ...cors }); ant.end(JSON.stringify(obj)); };
  if (anf.method === 'OPTIONS') { ant.writeHead(204, { ...cors, 'Access-Control-Allow-Methods': 'GET, POST' }); return ant.end(); }
  if (anf.method === 'GET' && anf.url === '/status') return sende(200, { ...letzterZustand, kopf: path.dirname(einst.kopf || '') === path.join(WURZEL, 'koepfe') ? path.basename(einst.kopf) : null, fenster: !!kopf && kopf.isVisible(), lage: kopf ? kopf.getBounds() : null, andock: einst.andock || null });
  // Eingebettetes Gesicht direkt von hier ausliefern (gleiche Adresse wie die Leitung -> keine Browser-Sperren)
  if (anf.method === 'GET' && /^\/(app|node_modules|koepfe)\//.test(anf.url)) {
    const rel = decodeURIComponent(anf.url.split('?')[0]);
    const datei = path.normalize(path.join(WURZEL, rel));
    const erlaubt = ['app', 'node_modules', 'koepfe'].some((o) => datei.startsWith(path.join(WURZEL, o) + path.sep));
    const typen = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.glb': 'model/gltf-binary', '.vrm': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json' };
    if (!erlaubt) { ant.writeHead(403); return ant.end(); }
    return fs.readFile(datei, (e, d) => {
      if (e) { ant.writeHead(404); return ant.end(); }
      ant.writeHead(200, { 'Content-Type': typen[path.extname(datei).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache', ...cors }); ant.end(d);
    });
  }
  if (anf.method === 'GET' && anf.url === '/ereignisse') {
    ant.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive', ...cors });
    // Neue Leitung bekommt sofort den aktuellen Stand
    ant.write('data: ' + JSON.stringify({ neutral: true, ausdruecke: letzterZustand.ausdruecke, denken: letzterZustand.denken }) + '\n\n');
    leitungen.add(ant); anf.on('close', () => leitungen.delete(ant));
    if (!einst.dienstAuto) { einst.dienstAuto = true; speichern(); }   // Hook darf Mimik künftig als Dienst nachstarten
    return;
  }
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
    if (anf.url === '/konsole') {   // Lage der TARS-Konsole (für den Magneten)
      const z = (v) => Number.isFinite(Number(v)) ? Math.round(Number(v)) : null;
      const neu = { x: z(j.x), y: z(j.y), b: z(j.b), h: z(j.h), zeit: Date.now() };
      // minimiert meldet Windows -32000 -> dann nicht mitwandern
      if (neu.x !== null && neu.y !== null && neu.x > -10000 && neu.y > -10000 && neu.b > 50 && neu.h > 50) { konsole = neu; mitwandern(); }
      return sende(200, { ok: true, angedockt: einst.andock || null });
    }
    if (anf.url === '/einbettung') {   // {"an":false} – eingebettetes Gesicht abgeschaltet: Hook startet keinen Dienst mehr nach
      einst.dienstAuto = !!j.an; speichern();
      return sende(200, { ok: true, dienstAuto: einst.dienstAuto });
    }
    if (anf.url === '/fenster') {   // {"an":true|false} – eigenes Mimik-Fenster zeigen oder schließen (Leitung bleibt)
      if (j.an) { if (!kopf) kopfFenster(); else kopf.show(); }
      if (!j.an && kopf) { if (DIENST) kopf.close(); else kopf.hide(); }
      return sende(200, { ok: true, fenster: !!kopf && kopf.isVisible() });
    }
    if (anf.url === '/zustand') { anKopf({ denken: !!j.denken }); return sende(200, { ok: true }); }
    if (anf.url === '/neutral') { letzterZustand.ausdruecke = {}; anKopf({ neutral: true }); return sende(200, { ok: true }); }
    sende(404, { fehler: 'unbekannt' });
  });
}).on('error', (e) => fehlerLog('Schnittstelle ' + PORT + ': ' + e.message)).listen(PORT, '127.0.0.1');

app.whenReady().then(() => { if (!DIENST) kopfFenster(); });
app.on('window-all-closed', () => { if (!DIENST) app.quit(); });
