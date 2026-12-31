// Mimik – der Kopf: VRM laden, Ausdrücke weich mischen, Blinzeln, Atmen, Blick folgt der Maus, Denk-Gesicht
// TARS & Schrubbi, 23.12.2026
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

// Deutsche Namen -> VRM-Ausdrücke (VRM-Namen direkt gehen auch). Mischungen als Liste.
const NAMEN = {
  freude: { happy: 1 }, wut: { angry: 1 }, trauer: { sad: 1 }, entspannt: { relaxed: 1 },
  ueberraschung: { surprised: 1 }, 'überraschung': { surprised: 1 },
  grinsen: { happy: 0.7, relaxed: 0.4 }, laecheln: { happy: 0.5, relaxed: 0.3 }, 'lächeln': { happy: 0.5, relaxed: 0.3 },
  aerger: { angry: 0.85, sad: 0.2 }, 'ärger': { angry: 0.85, sad: 0.2 }, sorge: { sad: 0.85, surprised: 0.25 },
  schalk: { happy: 0.6, angry: 0.35 }, muede: { relaxed: 0.85, sad: 0.25 }, 'müde': { relaxed: 0.85, sad: 0.25 },
  geruehrt: { happy: 0.5, sad: 0.7 },
  lachen: { lachen: 1, happy: 0.4 }, 'lautlachen': { lachen: 1, happy: 0.4 }, 'gerührt': { happy: 0.5, sad: 0.7 },
};
const BASIS = ['happy', 'angry', 'sad', 'relaxed', 'surprised'];
// Für Köpfe mit ARKit-Formen (z. B. MPFB/MakeHuman): Grundgefühl -> ARKit-Gewichte (beide Seiten)
const ARKIT = {
  happy: { mouthSmile: 0.9, cheekSquint: 0.3, eyeSquint: 0.1, eyeWide: 0.15, mouthUpperUp: 0.1, browOuterUp: 0.2 },
  angry: { browDown: 1, noseSneer: 0.55, mouthPress: 0.5, eyeSquint: 0.3, jawForward: 0.1 },
  sad: { browInnerUp: 0.9, mouthFrown: 0.8, mouthShrugLower: 0.3, mouthPucker: 0.1, eyeSquint: 0.1 },
  relaxed: { mouthSmile: 0.3, eyeBlink: 0.08, cheekSquint: 0.05 },
  // Lachen (31.12.): Mund offen, Wangen hoch, Augen klein – Kiefer + Kopf pulsieren (ha-ha-ha)
  lachen: { mouthSmile: 1, mouthUpperUp: 0.45, mouthLowerDown: 0.4, mouthStretch: 0.25, mouthDimple: 0.4, cheekSquint: 0.6, eyeSquint: 0.35, browOuterUp: 0.2, browInnerUp: 0.15, noseSneer: 0.15 },
  surprised: { browInnerUp: 1, browOuterUp: 1, eyeWide: 0.9, jawOpen: 0.3, mouthFunnel: 0.15 },
};
const SEITEN = ['Left', 'Right'];
let lachPuls = 0;   // 0..1, wird je Bild aus der Uhr gerechnet

// Läuft im Mimik-Fenster (Electron, window.mimik aus preload.js) und eingebettet (einbettung.html stellt window.mimik nach)
const meldung = document.getElementById('meldung') || { style: {}, textContent: '' };
const knopf = (id, f) => { const el = document.getElementById(id); if (el) el.onclick = f; };
knopf('b-menue', () => window.mimik.menue && window.mimik.menue());
knopf('b-regler', () => window.mimik.regler && window.mimik.regler());
window.addEventListener('contextmenu', (e) => { if (!window.mimik.menue) return; e.preventDefault(); window.mimik.menue(); });

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setClearColor(0x000000, 0);
renderer.setPixelRatio(window.devicePixelRatio);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const szene = new THREE.Scene();
const kamera = new THREE.PerspectiveCamera(22, 1, 0.05, 20);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
szene.add(new THREE.HemisphereLight(0xfff4ee, 0x3a2a30, 1.1));
const licht = new THREE.DirectionalLight(0xfff1e6, 2.2); licht.position.set(0.8, 1.6, 2); szene.add(licht);
const fuell = new THREE.DirectionalLight(0xdde6ff, 0.8); fuell.position.set(-1.2, 0.6, 1.2); szene.add(fuell);
const kante = new THREE.DirectionalLight(0xffd6e4, 1.0); kante.position.set(0, 1.5, -2); szene.add(kante);
const blickZiel = new THREE.Object3D(); szene.add(blickZiel);

let gltfKnochen = [];   // TARS-Kopf mit Skelett: [{k, anteil, ruhe, ruheWelt}]
let vrm = null, gltfKopf = null, morphNetze = [], kopfKnochen = null, nackenKnochen = null, brustKnochen = null, kopfPos = new THREE.Vector3(0, 1.4, 0);
const ziel = {}, ist = {}; let tempo = 1 / 0.4;           // Ausdrücke: Zielwert, aktueller Wert, Überblend-Tempo
let denken = false, denkGrad = 0;
let maus = { x: 0, y: 0 };
let naechstesBlinzeln = 2, blinzelZeit = -1;

function groesse() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h); kamera.aspect = w / h; kamera.updateProjectionMatrix();
}
window.addEventListener('resize', groesse); groesse();

async function ladeKopf(datei) {
  meldung.textContent = 'Kopf wird geladen …'; meldung.style.display = '';
  if (vrm) { szene.remove(vrm.scene); VRMUtils.deepDispose(vrm.scene); vrm = null; }
  if (gltfKopf) { szene.remove(gltfKopf); gltfKopf = null; morphNetze = []; }
  const loader = new GLTFLoader();
  loader.register((p) => new VRMLoaderPlugin(p));
  try {
    const url = /^https?:/i.test(datei) ? datei : 'file:///' + encodeURI(datei.replace(/\\/g, '/'));   // eingebettet kommt eine Web-Adresse
    const gltf = await loader.loadAsync(url);
    vrm = gltf.userData.vrm;
    if (!vrm) { richteGltfEin(gltf); return; }
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
    VRMUtils.rotateVRM0(vrm);
    vrm.scene.traverse((o) => { o.frustumCulled = false; });
    szene.add(vrm.scene);
    const h = vrm.humanoid;
    kopfKnochen = h.getNormalizedBoneNode('head'); nackenKnochen = h.getNormalizedBoneNode('neck'); brustKnochen = h.getNormalizedBoneNode('upperChest') || h.getNormalizedBoneNode('chest');
    // Arme aus der T-Pose nach unten (sonst ragen sie ins Bild)
    const la = h.getNormalizedBoneNode('leftUpperArm'), ra = h.getNormalizedBoneNode('rightUpperArm');
    if (la) la.rotation.z = -1.2; if (ra) ra.rotation.z = 1.2;
    vrm.update(0);
    kopfKnochen.getWorldPosition(kopfPos);
    // Bildausschnitt: ganzer Kopf + Schultern (Kopfknochen sitzt am Schädelansatz -> Mitte etwas höher)
    const mitte = new THREE.Vector3(kopfPos.x, kopfPos.y + 0.02, kopfPos.z);
    kamera.position.set(mitte.x, mitte.y + 0.02, mitte.z + 1.55);
    kamera.lookAt(mitte);
    if (vrm.lookAt) vrm.lookAt.target = blickZiel;
    for (const k of Object.keys(ist)) delete ist[k];
    meldung.style.display = 'none';
  } catch (e) {
    meldung.textContent = 'Kopf konnte nicht geladen werden: ' + e.message;
  }
}

// Hals-Biegung für glTF-Köpfe ohne Skelett: alles über dem Hals dreht sich um den Halspunkt,
// darunter bleibt stehen, dazwischen weicher Übergang (Winkel wird mit der Höhe hochgeblendet).
const hals = {
  uKopfWinkel: { value: new THREE.Vector3() },             // x = nicken, y = drehen, z = neigen (rad)
  uKopfDrehpunkt: { value: new THREE.Vector3(0, 1.5, 0.02) },
  uHals: { value: new THREE.Vector2(1.42, 1.55) },         // ab hier beginnt die Biegung, ab hier volle Drehung
};
const HALS_GLSL = `
uniform vec3 uKopfWinkel; uniform vec3 uKopfDrehpunkt; uniform vec2 uHals;
mat3 kopfDreh(vec3 a) {
  float cx = cos(a.x), sx = sin(a.x), cy = cos(a.y), sy = sin(a.y), cz = cos(a.z), sz = sin(a.z);
  mat3 rx = mat3(1.0, 0.0, 0.0,  0.0, cx, sx,  0.0, -sx, cx);
  mat3 ry = mat3(cy, 0.0, -sy,  0.0, 1.0, 0.0,  sy, 0.0, cy);
  mat3 rz = mat3(cz, sz, 0.0,  -sz, cz, 0.0,  0.0, 0.0, 1.0);
  return rx * ry * rz;
}
`;
function halsPatch(m) {
  if (m.userData.halsPatch) return; m.userData.halsPatch = true;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, hals);
    s.vertexShader = HALS_GLSL + s.vertexShader
      .replace('#include <morphnormal_vertex>', '#include <morphnormal_vertex>\n  objectNormal = kopfDreh(uKopfWinkel * smoothstep(uHals.x, uHals.y, position.y)) * objectNormal;')
      .replace('#include <morphtarget_vertex>', '#include <morphtarget_vertex>\n  transformed = kopfDreh(uKopfWinkel * smoothstep(uHals.x, uHals.y, position.y)) * (transformed - uKopfDrehpunkt) + uKopfDrehpunkt;');
  };
  m.needsUpdate = true;
}

// glTF-Kopf ohne VRM (Formen als Morph-Targets, ARKit-Namen). Kopf biegt sich am Hals (halsPatch).
function richteGltfEin(gltf) {
  gltfKopf = new THREE.Group(); gltfKopf.add(gltf.scene); szene.add(gltfKopf);
  morphNetze = []; gltfKnochen = [];
  // Hat der Kopf ein Skelett (Hals + Kopf), drehen wir echte Knochen statt den Shader zu biegen
  const knochen = {};
  gltf.scene.traverse((o) => { if (o.isBone && (o.name === 'head' || o.name === 'neck_01')) knochen[o.name] = o; });
  const mitSkelett = !!(knochen.head && knochen.neck_01);
  gltf.scene.traverse((o) => {
    o.frustumCulled = false;
    if (o.isMesh && o.morphTargetDictionary) morphNetze.push(o);
    if (o.isMesh && o.material) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) { if (!mitSkelett) halsPatch(m); if (m.transparent || m.alphaTest > 0) { m.alphaTest = 0.3; m.alphaToCoverage = true; m.transparent = false; m.depthWrite = true; m.needsUpdate = true; } }
    }
  });
  const box = new THREE.Box3().setFromObject(gltf.scene);
  if (mitSkelett) {
    gltf.scene.updateMatrixWorld(true);
    for (const [name, anteil] of [['neck_01', 0.4], ['head', 0.6]]) {
      const k = knochen[name], ruheWelt = new THREE.Quaternion(); k.getWorldQuaternion(ruheWelt);
      gltfKnochen.push({ k, anteil, ruhe: k.quaternion.clone(), ruheWelt, ruheWeltInv: ruheWelt.clone().invert() });
    }
  }
  const oben = box.max.y, mitteX = (box.min.x + box.max.x) / 2, mitteZ = (box.min.z + box.max.z) / 2;
  kopfPos.set(mitteX, oben - 0.13, mitteZ);                  // Augenhöhe ~13 cm unter dem Scheitel
  gltf.scene.position.sub(kopfPos); gltfKopf.position.copy(kopfPos);   // Drehpunkt = Kopfmitte
  const mitte = new THREE.Vector3(kopfPos.x, kopfPos.y - 0.05, kopfPos.z);
  kamera.position.set(mitte.x, mitte.y + 0.02, mitte.z + 1.15);
  kamera.lookAt(mitte);
  for (const k of Object.keys(ist)) delete ist[k];
  meldung.style.display = 'none';
  console.log('glTF-Kopf: ' + morphNetze.length + ' Netze mit Formen, ' + (morphNetze[0] ? Object.keys(morphNetze[0].morphTargetDictionary).length : 0) + ' Formen');
}

function setzeMorph(name, wert) {
  for (const n of morphNetze) { const i = n.morphTargetDictionary[name]; if (i !== undefined) n.morphTargetInfluences[i] = wert; }
}

function arkitAnwenden(blinzeln, bx, by) {
  const summe = {};
  const add = (k, v) => { summe[k] = (summe[k] || 0) + v; };
  for (const [gefuehl, rezept] of Object.entries(ARKIT)) {
    const w = ist[gefuehl] || 0; if (w < 0.001) continue;
    for (const [form, g] of Object.entries(rezept)) {
      if (form === 'browInnerUp' || form === 'jawOpen' || form === 'jawForward' || form === 'mouthFunnel' || form === 'mouthPucker' || form === 'mouthShrugLower' || form === 'cheekPuff') add(form, w * g);
      else for (const s of SEITEN) add(form + s, w * g);
    }
  }
  { const l = ist.lachen || 0; if (l > 0.001) add('jawOpen', l * (0.25 + 0.35 * lachPuls)); }
  for (const s of SEITEN) add('eyeBlink' + s, blinzeln);
  // Blick: ARKit-Augenformen (links/rechts vom Kopf aus gesehen)
  const rechts = Math.max(0, bx), links = Math.max(0, -bx), hoch = Math.max(0, by), runter = Math.max(0, -by);
  add('eyeLookOutLeft', rechts * 0.6); add('eyeLookInRight', rechts * 0.6);
  add('eyeLookInLeft', links * 0.6); add('eyeLookOutRight', links * 0.6);
  for (const s of SEITEN) { add('eyeLookUp' + s, hoch * 0.6); add('eyeLookDown' + s, runter * 0.6); }
  // Mundformen (aa, ih ...) direkt als Visemes durchreichen, falls vorhanden
  for (const n of morphNetze) {
    for (const name of Object.keys(n.morphTargetDictionary)) n.morphTargetInfluences[n.morphTargetDictionary[name]] = Math.min(1, summe[name] || ist[name] || 0);
  }
}

function setzeAusdruecke(liste, neutral) {
  if (neutral) for (const k of Object.keys(ziel)) ziel[k] = 0;
  // innerhalb eines Befehls gewinnt je Gesichtsteil der stärkere Wert; gegenüber früheren Befehlen ersetzt er
  const neu = {};
  for (const [name, wert] of Object.entries(liste || {})) {
    const m = NAMEN[name] || { [name]: 1 };
    for (const [vrmName, anteil] of Object.entries(m)) neu[vrmName] = Math.max(neu[vrmName] ?? 0, Math.max(0, Math.min(1, wert * anteil)));
  }
  Object.assign(ziel, neu);
}

let abklingUhr = null;
window.mimik.aufBefehl((b) => {
  if (b.dauer) tempo = 1 / Math.max(0.05, b.dauer);
  if (b.ausdruecke || b.neutral) { clearTimeout(abklingUhr); abklingUhr = null; }
  if (b.halten > 0) abklingUhr = setTimeout(() => { tempo = 1 / 2.5; setzeAusdruecke({}, true); }, b.halten * 1000);
  if (b.neutral) setzeAusdruecke({}, true);
  if (b.ausdruecke) setzeAusdruecke(b.ausdruecke, false);
  if (typeof b.denken === 'boolean') denken = b.denken;
});
let mausZiel = { x: 0, y: 0 };
window.mimik.aufMaus((m) => { mausZiel = m; });
window.mimik.aufKopf((p) => ladeKopf(p));

const uhr = new THREE.Clock();   // (Timer wäre neuer, Clock reicht)
function bild() {
  requestAnimationFrame(bild);
  const echtDt = uhr.getDelta(), dt = Math.min(echtDt, 0.1), t = uhr.elapsedTime;
  const folge = 1 - Math.exp(-echtDt * tempo * 3);   // Überblendung zeitbasiert, unabhängig von der Bildrate
  { const g = 1 - Math.exp(-echtDt * 6); maus.x += (mausZiel.x - maus.x) * g; maus.y += (mausZiel.y - maus.y) * g; }   // Blick weich nachführen
  if (gltfKopf) {
    for (const k of new Set([...Object.keys(ziel), ...Object.keys(ist)])) ist[k] = (ist[k] || 0) + ((ziel[k] || 0) - (ist[k] || 0)) * folge;
    naechstesBlinzeln -= dt;
    if (naechstesBlinzeln <= 0 && blinzelZeit < 0) { blinzelZeit = 0; naechstesBlinzeln = 2 + Math.random() * 4; }
    let blinz = 0;
    if (blinzelZeit >= 0) { blinzelZeit += dt; blinz = blinzelZeit < 0.07 ? blinzelZeit / 0.07 : Math.max(0, 1 - (blinzelZeit - 0.07) / 0.1); if (blinzelZeit > 0.17) blinzelZeit = -1; }
    denkGrad += ((denken ? 1 : 0) - denkGrad) * (1 - Math.exp(-echtDt * 3));
    const bx = THREE.MathUtils.clamp(maus.x, -1.5, 1.5) * (1 - denkGrad) + 0.6 * denkGrad;
    const by = THREE.MathUtils.clamp(-maus.y, -1.2, 1.2) * (1 - denkGrad) + 0.7 * denkGrad;
    arkitAnwenden(blinz, THREE.MathUtils.clamp(bx, -1, 1), THREE.MathUtils.clamp(by, -1, 1));
    // Kopf biegt sich am Hals (Shader), der Oberkörper bleibt ruhig
    // Lachen: Kopf leicht in den Nacken, hüpft im Ha-ha-Takt, wiegt etwas zur Seite
    const lach = ist.lachen || 0;
    lachPuls = Math.pow(0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 4.2), 1.5);
    hals.uKopfWinkel.value.set(
      Math.sin(t * 0.27 + 1) * 0.025 - by * 0.08 - denkGrad * 0.06 - lach * (0.13 + 0.05 * lachPuls),
      Math.sin(t * 0.35) * 0.05 + bx * 0.14 + lach * Math.sin(t * 1.3) * 0.06,
      Math.sin(t * 0.21 + 2) * 0.02 + denkGrad * 0.16 + lach * Math.sin(t * 0.9 + 1) * 0.07);
    if (gltfKnochen.length && !window.__keineKnochen) {   // echte Knochen: Hals nimmt 40 %, Kopf 60 % der Drehung
      const w = window.__w ? new THREE.Vector3(...window.__w) : hals.uKopfWinkel.value;
      for (const b of gltfKnochen) {
        const d = new THREE.Quaternion().setFromEuler(new THREE.Euler(w.x * b.anteil, w.y * b.anteil, w.z * b.anteil, 'XYZ'));
        const lokal = b.ruheWeltInv.clone().multiply(d).multiply(b.ruheWelt);
        b.k.quaternion.copy(b.ruhe).multiply(lokal);
      }
    }
  }
  if (vrm) {
    const em = vrm.expressionManager;
    // Ausdrücke weich zum Ziel
    for (const k of new Set([...Object.keys(ziel), ...Object.keys(ist)])) {
      const z = ziel[k] || 0, a = ist[k] || 0;
      ist[k] = a + (z - a) * folge;
      if (em && em.getExpression(k)) em.setValue(k, ist[k]);
    }
    // Blinzeln (nicht, wenn die Augen vor Freude eh zu sind)
    naechstesBlinzeln -= dt;
    if (naechstesBlinzeln <= 0 && blinzelZeit < 0 && (ist.happy || 0) < 0.6) { blinzelZeit = 0; naechstesBlinzeln = 2 + Math.random() * 4; }
    if (blinzelZeit >= 0) {
      blinzelZeit += dt;
      const b = blinzelZeit < 0.07 ? blinzelZeit / 0.07 : Math.max(0, 1 - (blinzelZeit - 0.07) / 0.1);
      if (em) em.setValue('blink', b);
      if (blinzelZeit > 0.17) { blinzelZeit = -1; if (em) em.setValue('blink', 0); }
    }
    // Denken: Kopf leicht schief, Blick nach oben rechts
    denkGrad += ((denken ? 1 : 0) - denkGrad) * (1 - Math.exp(-echtDt * 3));
    // Blick folgt der Maus, beim Denken nach oben weg
    const bx = THREE.MathUtils.clamp(maus.x, -1.5, 1.5) * (1 - denkGrad) + 0.6 * denkGrad;
    const by = THREE.MathUtils.clamp(-maus.y, -1.2, 1.2) * (1 - denkGrad) + 0.7 * denkGrad;
    blickZiel.position.set(kopfPos.x + bx * 0.5, kopfPos.y + by * 0.35, kopfPos.z + 1.0);
    // Kopf: leichte Eigenbewegung + ein bisschen der Maus nach + Denk-Neigung
    if (kopfKnochen) {
      kopfKnochen.rotation.y = Math.sin(t * 0.35) * 0.04 + bx * 0.12;
      kopfKnochen.rotation.x = Math.sin(t * 0.27 + 1) * 0.025 - by * 0.08 - denkGrad * 0.06;
      kopfKnochen.rotation.z = Math.sin(t * 0.21 + 2) * 0.02 + denkGrad * 0.14;
    }
    // Atmen
    if (brustKnochen) brustKnochen.rotation.x = Math.sin(t * 1.6) * 0.015;
    if (nackenKnochen) nackenKnochen.rotation.y = bx * 0.05;
    vrm.update(dt);
  }
  renderer.render(szene, kamera);
}

window.mimik.einstellungen().then((e) => ladeKopf(e.kopf));
bild();
