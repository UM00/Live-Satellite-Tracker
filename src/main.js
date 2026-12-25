// main.js - sets up the 3D view and runs the frame loop.
//
// WHAT LOADS WHEN (to get the globe on screen fast on a slow connection):
//   at once        Three.js, the globe, the famous satellites, passes
//   globe is up    the star catalogue and sky chart (~70 KB), then Starlink
//                  (the biggest download: ~11,000 orbits, as CSV)
//   when opened    Sun/Moon crossings, close approaches, debris, search: each
//                  folding panel brings its own code (import()) the first time it opens

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { SimClock } from './clock.js';
import { gmst } from './astro/sidereal.js';
import { sunDirection, sunRaDec } from './astro/sun.js';
import { toSceneXYZ } from './astro/frames.js';
import { Globe } from './scene/globe.js';
import { fetchGP, fetchGPcsv, fetchSatcat, forgetGP } from './data/celestrak.js';
import { aboutText, stdMagFromRcs } from './data/catalog.js';
import { Satellite } from './orbit/satellite.js';
import { SatelliteView } from './scene/satelliteView.js';
import { compass, findPasses, makeObserver, skyAt, sunLook, swarmInSky } from './orbit/passes.js';
import { fmtMag } from './orbit/brightness.js';
import { FAMOUS } from './orbit/famous.js';
import { PassesPanel } from './ui/passesPanel.js';
import { SwarmView } from './scene/swarmView.js';
import { SHELLS, meanAltitudeKm, shellOf } from './orbit/starlink.js';

// ---------------------------------------------------------------- renderer, scene, camera
const view = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
view.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.01, 2000);

// Orbit around Earth's centre: drag to turn, wheel to zoom. The camera is in
// the ECI frame, so with "Live" speed you can watch Earth turn beneath it.
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.enablePan = false;
controls.minDistance = 1.15;   // just above the clouds
controls.maxDistance = 70;     // geostationary orbit is at 6.6 Earth radii; Chandra reaches 22

const globe = new Globe(scene, `${import.meta.env.BASE_URL}textures/`);
const clock = new SimClock();

// ---------------------------------------------------------------- helpers
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** import() once, on first use; after a failure (offline, say) the next call tries again. */
function once(load) {
  let promise = null;
  return () => (promise ??= load().catch((err) => { promise = null; throw err; }));
}

// Folding panels remember whether you left them open (saved in this browser).
const OPEN_KEY = 'tracker:open';
function rememberOpen(box) {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(OPEN_KEY)) ?? {}; } catch { /* ignore */ }
  if (typeof saved[box.id] === 'boolean') box.open = saved[box.id];
  box.addEventListener('toggle', () => {
    try {
      const now = JSON.parse(localStorage.getItem(OPEN_KEY)) ?? {};
      localStorage.setItem(OPEN_KEY, JSON.stringify({ ...now, [box.id]: box.open }));
    } catch { /* full or blocked */ }
  });
}

const sunScene = new THREE.Vector3();
function sunInScene(date) {
  return sunScene.fromArray(toSceneXYZ(sunDirection(date))).normalize();
}

// Start looking at the day side (for the REAL now), turned a little so the dawn/dusk line shows.
const start = sunInScene(clock.now()).clone();
// ?at=2026-12-14T19:42Z starts the clock at another moment (e.g. to preview a pass tonight).
const at = new URLSearchParams(location.search).get('at');
if (at && !Number.isNaN(Date.parse(at))) {
  clock.jumpTo(new Date(at));
  document.querySelector('#speed button[data-speed="1"]').classList.remove('on');   // not "Live" any more
}
start.applyAxisAngle(new THREE.Vector3(0, 1, 0), -0.6).setY(start.y + 0.25).setLength(3.4);
camera.position.copy(start);

// ---------------------------------------------------------------- where you are
// Chosen in this order: ?loc=lat,lon in the address, then a place typed in
// before (saved in this browser), then the browser's own location (it asks).
// Your location never leaves the browser: all the sums happen here.
const LOCATION_KEY = 'tracker:location';
const hudYou = document.getElementById('hud-you');
const locForm = document.getElementById('loc-form');
const locInput = document.getElementById('loc-input');
let observer = null;                 // makeObserver(...) once known
let youMarker = null;

function fmtPlace(lat, lon) {
  return `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'}`;
}

function setLocation(lat, lon, { save = false } = {}) {
  observer = makeObserver(lat, lon, 0);
  if (save) localStorage.setItem(LOCATION_KEY, JSON.stringify({ lat, lon }));
  if (!youMarker) {
    youMarker = new THREE.Mesh(new THREE.SphereGeometry(0.014, 16, 8), new THREE.MeshBasicMaterial({ color: 0x7ee08a }));
    globe.attachToGround(youMarker, new THREE.Vector3());
  }
  // Lifted just above the cloud layer (globe.js) so the clouds don't hide it.
  youMarker.position.fromArray(toSceneXYZ(observer.ecef)).multiplyScalar(1.009);
  hudYou.textContent = fmtPlace(lat, lon);
  locInput.value = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
  refreshPasses(clock.now());
  transitWindow = null;                            // re-plan transits for the new place
}

// "51.48, -0.01" -> [51.48, -0.01], or null if it isn't a place on Earth.
function parsePlace(text) {
  const m = text.trim().match(/^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = Number(m[1]), lon = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lat, lon] : null;
}

function askBrowser() {
  if (!('geolocation' in navigator)) { hudYou.textContent = 'not available: type it in'; return; }
  hudYou.textContent = 'asking the browser…';
  navigator.geolocation.getCurrentPosition(
    (p) => setLocation(p.coords.latitude, p.coords.longitude, { save: true }),
    () => {
      hudYou.textContent = 'not shared';
      locForm.hidden = false;
      passesPanel.message('Share your location, or type it in on the left, to see when satellites pass over you.');
    },
    { maximumAge: 10 * 60 * 1000, timeout: 15000 },
  );
}

document.getElementById('loc-edit').addEventListener('click', () => {
  locForm.hidden = !locForm.hidden;
  if (!locForm.hidden) locInput.focus();
});
locForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const place = parsePlace(locInput.value);
  locInput.classList.toggle('bad', !place);
  if (place) { setLocation(...place, { save: true }); locForm.hidden = true; }
});
document.getElementById('loc-gps').addEventListener('click', () => { locForm.hidden = true; askBrowser(); });

// ---------------------------------------------------------------- satellites shown by name
// The famous ones (famous.js) and any you searched for (below). Each is loaded
// on its own (one small CelesTrak request each, cached 2 h). One of them is
// "in focus": its orbit is drawn, the card shows its details, "Follow" rides
// along with it, and the passes and transit panels are about it.
const labelLayer = document.getElementById('labels');
const tracked = new Map();           // key -> { info, view: SatelliteView, button, li }
let focus = null;                    // the entry in focus
const focusCard = {
  name: document.getElementById('focus-name'),
  about: document.getElementById('focus-about'),
  over: document.getElementById('focus-over'),
  alt: document.getElementById('focus-alt'),
  speed: document.getElementById('focus-speed'),
  orbit: document.getElementById('focus-orbit'),
  age: document.getElementById('focus-age'),
};
const followButton = document.getElementById('follow');
const params = new URLSearchParams(location.search);
// ?sat=hubble (a famous one's key) or ?sat=48274 (any catalogue number); ?follow= also rides along.
let wantedFocus = (params.get('follow') ?? params.get('sat') ?? 'iss').toLowerCase();
const wantedFamous = FAMOUS.find((f) => String(f.id) === wantedFocus);
if (wantedFamous) wantedFocus = wantedFamous.key;
const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;

/** A button in one of the lists, disabled until its orbit has arrived. */
function addEntry(info, list, onRemove) {
  const li = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.disabled = true;
  button.title = info.name;
  button.style.color = hex(info.color);
  const dot = document.createElement('span');
  dot.className = 'dot';
  dot.style.background = hex(info.color);
  button.append(dot, info.label);                  // text, not HTML: searched names come from outside
  button.addEventListener('click', () => { setFocus(info.key); if (!following) followButton.click(); });
  li.append(button);
  if (onRemove) {
    const x = document.createElement('button');
    x.type = 'button';
    x.className = 'remove';
    x.textContent = '×';
    x.title = `Stop showing ${info.label}`;
    x.setAttribute('aria-label', x.title);
    x.addEventListener('click', onRemove);
    li.append(x);
  }
  list.appendChild(li);
  const entry = { info, view: null, button, li };
  tracked.set(info.key, entry);
  return entry;
}

/** Its orbit has arrived: put it on the globe and enable its button. */
function attach(entry, record) {
  const { info, button } = entry;
  const sat = new Satellite(record);
  sat.stdMag = info.stdMag;                        // for brightness estimates (brightness.js); null = unknown
  entry.view = new SatelliteView(scene, sat, labelLayer, { color: info.color, label: info.label, showOrbit: false });
  button.disabled = false;
  button.style.color = '';
  button.querySelector('.dot').title = sat.name;
  console.info(`${info.label}: CelesTrak name "${sat.name}", epoch ${sat.epoch.toISOString()}`);
  // The ISS is the default until the satellite asked for (?sat= or ?follow=) arrives.
  if (info.key === wantedFocus) {
    setFocus(info.key);
    if (params.has('follow')) setFollowing(true);
  } else if (!focus && info.key === 'iss') {
    setFocus(info.key);
  }
}

const famousList = document.getElementById('famous-list');
const famousLoaded = FAMOUS.map((info) => {
  const entry = addEntry(info, famousList);
  return fetchGP({ CATNR: info.id })
    .then(({ records }) => attach(entry, records[0]))
    .catch((err) => {
      entry.button.title = `${info.name}: could not download its orbit`;
      console.error(`Could not load ${info.name} (catalogue ${info.id}) from CelesTrak:`, err);
    });
});

function setFocus(key) {
  const entry = tracked.get(key);
  if (!entry?.view) return;
  if (focus) { focus.view.setOrbitVisible(false); focus.view.setHighlighted(false); focus.button.classList.remove('on'); }
  focus = entry;
  entry.view.setOrbitVisible(true);
  entry.view.setHighlighted(true);
  entry.button.classList.add('on');
  const { info } = entry;
  focusCard.name.textContent = info.name;
  focusCard.name.style.color = hex(info.color);
  focusCard.about.textContent = info.about;
  const shape = entry.view.sat.orbitShape();
  const round = (km) => (km > 2000 ? Math.round(km / 100) * 100 : Math.round(km)).toLocaleString();
  const period = entry.view.sat.periodMinutes;
  const every = period < 120 ? `${period.toFixed(0)} min` : `${(period / 60).toFixed(1)} h`;
  focusCard.orbit.textContent = Math.abs(shape.apogeeKm - shape.perigeeKm) < 50
    ? `once every ${every}, tilted ${shape.inclination.toFixed(1)}°`
    : `once every ${every}, ${round(shape.perigeeKm)}–${round(shape.apogeeKm)} km, tilted ${shape.inclination.toFixed(1)}°`;
  followButton.disabled = false;
  setFollowing(following);                         // refresh the button's text
  passesPanel.setSatellite(info.label, info.nakedEye);
  passWindow = null;                               // re-plan passes for this satellite
  checkPasses(clock.now());
  if (transitsPanel) transitsPanel.setSatellite(info.label);
  else transitsBox.querySelector('.tr-title').textContent = `${info.label} in front of the Sun or Moon`;
  transitWindow = null;
  if (conjPanel) {
    conjPanel.setFocusLabel(info.label);
    if (conjPanel.mode.value === 'FOCUS') loadConjunctions();
  }
}

// ---------------------------------------------------------------- any satellite, searched for
// Found in CelesTrak's catalogue (searchPanel.js, catalog.js), then added to
// "Your picks" like the famous ones. The catalogue records are kept in this
// browser so the picks come back next time (just the orbit is fetched again).
const PICKS_KEY = 'tracker:picks';
const MAX_PICKS = 8;
const PICK_COLORS = [0x74c0fc, 0xffe066, 0xf783ac, 0x96f2d7, 0xffa94d, 0xb197fc, 0xa9e34b, 0xff8787];
const picksTitle = document.getElementById('picks-title');
const picksList = document.getElementById('picks-list');
// The search box's code arrives the first time you click into it (or press Find).
const searchForm = document.getElementById('search-form');
const searchStatus = document.getElementById('search-status');
let searchPanel = null;
const loadSearch = once(() => import('./ui/searchPanel.js').then(({ SearchPanel }) => {
  searchForm.removeEventListener('submit', searchBeforeLoaded);
  searchPanel = new SearchPanel(searchForm, searchStatus, document.getElementById('search-results'), (record) => pickFromCatalog(record));
  return searchPanel;
}));
function searchBeforeLoaded(e) {
  e.preventDefault();
  searchStatus.textContent = 'One moment…';
  loadSearch().then((panel) => panel.search(panel.input.value))
    .catch((err) => { searchStatus.textContent = `Could not load the search (${err.message}). Try again.`; });
}
searchForm.addEventListener('submit', searchBeforeLoaded);
searchForm.querySelector('input').addEventListener('focus', () => loadSearch().catch(() => { /* reported on submit */ }));

const picks = () => [...tracked.values()].filter((e) => e.info.catalog);

function infoFromCatalog(record) {
  const id = Number(record.NORAD_CAT_ID);
  const used = new Set(picks().map((e) => e.info.color));
  const stdMag = stdMagFromRcs(record.RCS);
  return {
    key: `cat${id}`, id, catalog: record,
    label: record.OBJECT_NAME.length > 22 ? `${record.OBJECT_NAME.slice(0, 21)}…` : record.OBJECT_NAME,
    name: record.OBJECT_NAME,
    color: PICK_COLORS.find((c) => !used.has(c)) ?? PICK_COLORS[id % PICK_COLORS.length],
    stdMag,
    // Brighter than about +4 at 1000 km: visible to the naked eye on a good pass.
    nakedEye: stdMag == null ? null : stdMag <= 4,
    about: `${aboutText(record)} ${stdMag == null ? 'Its size is not published, so there is no brightness estimate.'
      : `Brightness guessed from its radar size (about magnitude ${fmtMag(stdMag)} at 1,000 km): rough, ±2 magnitudes.`}`,
  };
}

/**
 * Show a catalogue object: it may already be shown (a famous one, or picked
 * before); otherwise fetch its orbit and add it. quiet: restoring saved picks.
 */
async function pickFromCatalog(record, { quiet = false } = {}) {
  const id = Number(record.NORAD_CAT_ID);
  const known = [...tracked.values()].find((e) => e.info.id === id);
  if (known) {
    if (!quiet && known.view) {
      setFocus(known.info.key);
      if (!following) followButton.click();
      searchPanel?.say(`${known.info.name} is already shown: now in focus.`);
    }
    return;
  }
  const info = infoFromCatalog(record);
  const entry = addEntry(info, picksList, () => removePick(info.key));
  showPicks();
  if (!quiet) searchPanel?.say(`Downloading the orbit of ${info.name}…`);
  try {
    const { records } = await fetchGP({ CATNR: id }, { allowEmpty: true });
    if (!tracked.has(info.key)) return;            // removed while loading
    if (!records.length) {
      removePick(info.key);
      if (!quiet) searchPanel?.say(`CelesTrak publishes no current orbit for ${info.name}. Some objects (classified ones, or ones that are lost or not yet identified) have none.`, true);
      return;
    }
    attach(entry, records[0]);
    while (picks().length > MAX_PICKS) removePick(picks()[0].info.key);   // oldest first
    savePicks();
    if (!quiet) {
      setFocus(info.key);
      if (!following) followButton.click();
      const shape = entry.view.sat.orbitShape();
      searchPanel?.say(`Showing ${info.name}: ${Math.round((shape.perigeeKm + shape.apogeeKm) / 2).toLocaleString()} km up, once round every ${entry.view.sat.periodMinutes < 120 ? `${entry.view.sat.periodMinutes.toFixed(0)} min` : `${(entry.view.sat.periodMinutes / 60).toFixed(1)} h`}.`);
    }
  } catch (err) {
    removePick(info.key);
    if (!quiet) searchPanel?.say(`Could not download the orbit of ${info.name} (${err.message}).`, true);
    console.error(`Could not load catalogue ${id}:`, err);
  }
}

function removePick(key) {
  const entry = tracked.get(key);
  if (!entry) return;
  if (focus === entry) {
    focus.view.setOrbitVisible(false);
    focus = null;
    setFollowing(false);
    setFocus('iss');
  }
  entry.view?.dispose();
  entry.li.remove();
  tracked.delete(key);
  showPicks();
  savePicks();
}

function showPicks() { picksTitle.hidden = picksList.hidden = picks().length === 0; }
function savePicks() {
  try { localStorage.setItem(PICKS_KEY, JSON.stringify(picks().filter((e) => e.view).map((e) => e.info.catalog))); } catch { /* full or blocked */ }
}

// Picks from last time, then a catalogue number asked for in the address (?sat=48274).
{
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem(PICKS_KEY)) ?? []; } catch { /* ignore */ }
  for (const record of saved.slice(-MAX_PICKS)) if (record?.NORAD_CAT_ID) pickFromCatalog(record, { quiet: true });
  if (/^\d+$/.test(wantedFocus) && !wantedFamous) {
    wantedFocus = `cat${Number(wantedFocus)}`;
    fetchSatcat({ CATNR: Number(wantedFocus.slice(3)) })
      .then(({ records }) => records[0] && pickFromCatalog(records[0], { quiet: true }))
      .catch((err) => console.error('Could not look up the satellite asked for:', err));
  }
}

// "Follow" has two styles, depending on the orbit:
//  - LOW orbits (ISS, Hubble, Terra...): ride along just behind the satellite,
//    looking down at the ground it's crossing.
//  - HIGH orbits (GPS, GOES, Chandra): look down onto the orbit's PLANE from
//    outside, so the whole ring or ellipse, Earth and the satellite all fit.
//    The direction perpendicular to the plane is r x v (position cross
//    velocity, the "angular momentum" direction). A slight tilt toward the
//    satellite keeps the camera off the exact pole, where the controls' "up"
//    direction becomes ambiguous.
// Dragging the view stops following.
let following = false;
function setFollowing(on) {
  following = on;
  followButton.classList.toggle('on', on);
  const name = focus?.info.label ?? '';
  followButton.textContent = on ? `Following ${name}` : `Follow ${name}`;
}
followButton.addEventListener('click', () => {
  setFollowing(!following);
  if (following && focus?.view.visible && focus.view.position.length() < 3 && camera.position.length() > 4) {
    camera.position.setLength(2.2);                // low orbit: come in close
  }
});
controls.addEventListener('start', () => setFollowing(false));

const camTarget = new THREE.Vector3();
const satDir = new THREE.Vector3(), planeNormal = new THREE.Vector3();
function followFocus(dt, now) {
  if (!following || !focus?.view.visible) return;
  const ease = 1 - Math.exp(-dt / 0.35);           // smooth: eases in over ~1 s
  const view = focus.view;
  const r = view.position.length();
  satDir.copy(view.position).normalize();
  if (r < 3) {
    // Low: same distance from Earth as now (zoom is yours), turned toward the satellite.
    const distance = Math.max(camera.position.length(), r * 1.25);
    camTarget.copy(camera.position).normalize().lerp(satDir, ease).normalize().multiplyScalar(distance);
    camera.position.copy(camTarget);
    return;
  }
  const pv = view.sat.stateAt(now);
  if (!pv) return;
  const p = toSceneXYZ(pv.position), v = toSceneXYZ(pv.velocity);
  planeNormal.fromArray(p).cross(new THREE.Vector3().fromArray(v)).normalize();
  if (planeNormal.dot(camera.position) < 0) planeNormal.negate();     // stay on the side we're already on
  const apogee = (view.sat.orbitShape().apogeeKm + 6378.137) / 6378.137;  // Earth radii
  camTarget.copy(planeNormal).addScaledVector(satDir, 0.35).normalize().multiplyScalar(apogee * 2.7);
  camera.position.lerp(camTarget, ease);
}

// ---------------------------------------------------------------- passes over you
const PASS_DAYS = 5;
let passWindow = null;               // { from, until }: the stretch of time the list covers

const passesPanel = new PassesPanel(document.getElementById('passes'), (pass) => {
  // Jump to 30 s before it appears, at real speed, riding along with it.
  clock.jumpTo(new Date(pass.visible.start.time.getTime() - 30 * 1000));
  clock.setSpeed(1);
  for (const b of document.querySelectorAll('#speed button')) b.classList.remove('on');
  if (!following) followButton.click();
});

function refreshPasses(now) {
  if (!observer || !focus) return;
  const sat = focus.view.sat;
  // Search from 20 min back, so a pass already under way is listed with its real start.
  const passes = findPasses(sat, observer, new Date(now.getTime() - 20 * 60 * 1000), PASS_DAYS * 24)
    .filter((p) => p.set.time > now);
  // Something to find each pass by: what's near where it appears, and near its highest point
  // (once the star catalogue is here: it is re-planned then).
  for (const p of passes) {
    const v = p.visible;
    if (!v || !skyLib) continue;
    const { landmarkNear, nightSky } = skyLib;
    v.startNear = landmarkNear(nightSky(observer, v.start.time, { starLimit: 2.6 }), v.start);
    v.topNear = landmarkNear(nightSky(observer, v.top.time, { starLimit: 2.6 }), v.top);
  }
  passWindow = { from: now.getTime(), until: passes.length ? passes[0].set.time.getTime() : now.getTime() + 6 * 3600e3 };
  // A geostationary satellite never rises or sets: it's always up, or never.
  const sky = skyAt(sat, observer, now);
  if (!passes.length && sky && sky.el > 0) {
    const dir = compass(sky.az).long;
    passesPanel.message(`${focus.info.label} never rises or sets from here: it hangs in the same spot, ${dir}, ${Math.round(sky.el)}° above the horizon (too faint to see without a telescope).`);
    return;
  }
  passesPanel.show(passes, now, sat.dataAgeHours(now), PASS_DAYS);
}

// Called a few times a second. Re-plans when the first pass in the list is over,
// or when the clock was moved outside the planned stretch.
function checkPasses(now) {
  if (!observer || !focus) return;
  const t = now.getTime();
  if (!passWindow || t < passWindow.from - 1000 || t > passWindow.until) refreshPasses(now);
  else passesPanel.tick(now);
}

// ---------------------------------------------------------------- crossing the Sun or Moon
// When the satellite passes in front of the Sun or Moon, seen from within a
// chosen distance of you (transits.js). ~0.1 s of work, so only while open.
const TRANSIT_DAYS = 10;
const LOW_ORBIT_MINUTES = 130;       // the ISS's is 93; above ~2,000 km a satellite is too small to see on the disc
const transitsBox = document.getElementById('transits');
const transitKm = document.getElementById('tr-km');
let transitWindow = null;            // { from, until }: like passWindow
let transitsPanel = null;            // these two arrive when the panel is first opened
let findTransits = null;
const loadTransits = once(() => Promise.all([import('./ui/transitsPanel.js'), import('./orbit/transits.js')]).then(([ui, orbit]) => {
  transitsPanel = new ui.TransitsPanel(transitsBox);
  findTransits = orbit.findTransits;
  if (focus) transitsPanel.setSatellite(focus.info.label);
  transitWindow = null;
}));
function openTransits() {
  if (!transitsBox.open) return;
  loadTransits().then(() => checkTransits(clock.now())).catch((err) => {
    transitsBox.querySelector('.tr-headline').textContent = `Could not load this panel (${err.message}). Close and open it to try again.`;
    console.error('Transits panel:', err);
  });
}

function refreshTransits(now) {
  if (!focus) return;
  const sat = focus.view.sat;
  transitWindow = { from: now.getTime(), until: now.getTime() + 6 * 3600e3 };
  if (!observer) { transitsPanel.message('Share your location, or type it in on the left, to find crossings near you.'); return; }
  if (sat.periodMinutes > LOW_ORBIT_MINUTES) {
    transitsPanel.message(`${focus.info.label} is too far away to see against the Sun or Moon: only satellites in low orbit, like the ISS, are big and close enough.`);
    return;
  }
  const maxKm = Number(transitKm.value);
  const transits = findTransits(sat, observer, now, TRANSIT_DAYS, { maxKm });
  // Re-plan just after the next one, so the list moves on.
  const next = transits.find((t) => t.time > now);
  if (next) transitWindow.until = Math.min(transitWindow.until, next.time.getTime() + 5000);
  transitsPanel.show(transits, { maxKm, days: TRANSIT_DAYS, dataAgeHours: sat.dataAgeHours(now), now });
}

function checkTransits(now) {
  if (!transitsBox.open || !transitsPanel) return;
  const t = now.getTime();
  if (!transitWindow || t < transitWindow.from - 1000 || t > transitWindow.until) refreshTransits(now);
}
transitKm.addEventListener('change', () => { transitWindow = null; checkTransits(clock.now()); });
transitsBox.addEventListener('toggle', openTransits);
rememberOpen(transitsBox);
openTransits();

// ---------------------------------------------------------------- Starlink
// The whole constellation: ~11,000 satellites, positions computed in a worker
// (swarm.worker.js) and drawn as one point cloud (swarmView.js).
let starlink = null;                 // a SwarmView once the data has arrived
let picked = null;                   // { index, view: SatelliteView } for a clicked Starlink
const starlinkOn = document.getElementById('starlink-on');
const starlinkCount = document.getElementById('starlink-count');
const starlinkPicked = document.getElementById('starlink-picked');
const tooltip = document.getElementById('tooltip');
const nf = new Intl.NumberFormat();

// The biggest download (~11,000 orbits), so it waits until the globe and the
// famous satellites are up (or 5 s), and until Starlink is switched on. CSV is
// well under half the size of JSON; if it fails, a copy saved as JSON by an
// older version of the page still works.
const loadStarlink = once(async () => {
  try {
    const { records } = await fetchGPcsv({ GROUP: 'starlink' });
    forgetGP({ GROUP: 'starlink' });             // the 4.7 MB JSON an older version saved
    return records;
  } catch (err) {
    console.warn('Starlink as CSV failed; trying JSON.', err);
    return (await fetchGP({ GROUP: 'starlink' })).records;
  }
});
let firstThingsLoaded = false;
Promise.race([Promise.allSettled([globe.ready, ...famousLoaded]), wait(5000)]).then(() => {
  firstThingsLoaded = true;
  loadSky().catch((err) => console.error('Could not load the star catalogue:', err));
  wantStarlink();
});
function wantStarlink() {
  if (!firstThingsLoaded || !starlinkOn.checked || starlink) return;
  loadStarlink().then((records) => {
    if (starlink) return;
    starlink = new SwarmView(scene, records, shellOf);
    starlink.setVisible(starlinkOn.checked);
    if (debris) starlink.setDim(true);
    // The legend: one line per shell, with how many satellites are in it.
    const counts = new Map();
    for (const r of records) counts.set(shellOf(r), (counts.get(shellOf(r)) ?? 0) + 1);
    document.getElementById('starlink-legend').replaceChildren(...SHELLS.filter((sh) => counts.get(sh)).map((sh) => {
      const li = document.createElement('li');
      li.innerHTML = `<span class="dot" style="background:#${sh.color.toString(16).padStart(6, '0')}"></span>${sh.label}<span class="n">${nf.format(counts.get(sh))}</span>`;
      return li;
    }));
  }).catch((err) => {
    // 403: CelesTrak's limit of one download every 2 hours, which counts per
    // network (IP address), so another browser on the same network can use it up.
    starlinkCount.textContent = err.status === 403 ? '(not available right now)' : '(could not download)';
    starlinkPicked.textContent = err.status === 403
      ? 'CelesTrak allows one Starlink download every 2 hours per network, and it has already been used from yours. Try again later.'
      : 'CelesTrak could not be reached. Check your connection and reload the page.';
    console.error('Could not load Starlink from CelesTrak:', err);
  });
}

starlinkOn.addEventListener('change', () => {
  wantStarlink();
  starlink?.setVisible(starlinkOn.checked);
  if (!starlinkOn.checked) { if (picked?.swarm === starlink) pick(null); tooltip.hidden = true; }
});

// Pointing and clicking. A "raycaster" sends a ray from the camera through the
// mouse pointer and reports which dots it passes close to. A debris cloud
// (below), when shown, is in front of Starlink.
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerDown = null;

/** The dot under the pointer: { swarm, index }, or null. */
function satelliteUnder(e) {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  for (const swarm of [debris?.view, starlink]) {
    const index = swarm ? swarm.pick(raycaster, camera) : -1;
    if (index >= 0) return { swarm, index };
  }
  return null;
}

/** One line about a dot: name, height, and which shell or break-up it belongs to. */
function describeDot({ swarm, index }) {
  const rec = swarm.records[index];
  const what = swarm === starlink ? shellOf(rec).label : `from ${debris.event.title} (${debris.event.date.slice(0, 4)})`;
  return `${rec.OBJECT_NAME} · ${meanAltitudeKm(rec).toFixed(0)} km · ${what}`;
}

renderer.domElement.addEventListener('pointermove', (e) => {
  if (pointerDown) return;                      // dragging the view: no hover
  const hit = satelliteUnder(e);
  tooltip.hidden = !hit;
  if (hit) {
    tooltip.textContent = describeDot(hit);
    tooltip.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 12}px)`;
  }
  renderer.domElement.style.cursor = hit ? 'pointer' : '';
});
renderer.domElement.addEventListener('pointerleave', () => { tooltip.hidden = true; });
renderer.domElement.addEventListener('pointerdown', (e) => { pointerDown = { x: e.clientX, y: e.clientY }; });
renderer.domElement.addEventListener('pointerup', (e) => {
  const click = pointerDown && Math.hypot(e.clientX - pointerDown.x, e.clientY - pointerDown.y) < 5;
  pointerDown = null;
  if (click && (starlink || debris)) pick(satelliteUnder(e));   // a click (not a drag): select, or clear on empty space
});

// Show one dot's orbit and name, like the ISS. (Names come from CelesTrak: set as text.)
function pick(hit) {
  if (picked) { picked.view.dispose(); picked = null; }
  starlinkPicked.textContent = 'Point at a dot to see which satellite it is; click to show its orbit.';
  debrisPanel?.say('');
  if (!hit) return;
  const rec = hit.swarm.records[hit.index];
  const sat = new Satellite(rec);
  const color = hit.swarm === starlink ? shellOf(rec).color : debrisLib.partOf(debris.event, rec.OBJECT_NAME)?.part.color ?? 0xffffff;
  picked = { swarm: hit.swarm, view: new SatelliteView(scene, sat, labelLayer, { color, label: rec.OBJECT_NAME }) };
  const shape = sat.orbitShape();
  const round = `once round every ${sat.periodMinutes.toFixed(0)} min`;
  if (hit.swarm === starlink) {
    const b = document.createElement('b');
    b.textContent = rec.OBJECT_NAME;
    starlinkPicked.replaceChildren(b, `: ${shellOf(rec).label}, ~${meanAltitudeKm(rec).toFixed(0)} km up, ${round}, `
      + `launched ${rec.OBJECT_ID?.slice(0, 4)} (${rec.OBJECT_ID}). Click empty space to clear.`);
  } else {
    debrisPanel.say(`${rec.OBJECT_NAME} (catalogue ${rec.NORAD_CAT_ID}): ${Math.round(shape.perigeeKm)}–${Math.round(shape.apogeeKm)} km up, `
      + `tilted ${shape.inclination.toFixed(1)}°, ${round}. Click empty space to clear.`);
  }
}

// ---------------------------------------------------------------- close approaches in orbit
// SOCRATES's list (socrates.js), one approach worked out again (conjunction.js)
// and shown on the globe: both orbits, the meeting point, and a line between
// the two in the last minutes, with "Watch it happen" to jump there.
const CONJ_RELOAD_MS = 2 * 60 * 60 * 1000;     // as often as CelesTrak allows; a run lasts a week
const conjBox = document.getElementById('conjunctions');
let conjPanel = null;                // these arrive when the panel is first opened
let socrates = null;                 // socrates.js
let closestApproach = null;
const loadConjCode = once(() => Promise.all([
  import('./ui/conjunctionsPanel.js'), import('./data/socrates.js'), import('./orbit/conjunction.js'),
]).then(([ui, data, orbit]) => {
  socrates = data;
  closestApproach = orbit.closestApproach;
  conjPanel = new ui.ConjunctionsPanel(conjBox, {
    onMode: () => { conjLoaded = null; clearEncounter(); loadConjunctions(); },
    onPick: (c) => pickConjunction(c),
    onWatch: (c, ca) => watchConjunction(ca),
    onTrack: (id) => loadSearch().then((panel) => { panel.input.value = String(id); panel.search(String(id)); }),
  });
  if (focus) conjPanel.setFocusLabel(focus.info.label);
}));
let conjLoaded = null;               // { key, at }: what the list shows, and when it was loaded
let encounter = null;                // { c, sats, views, marker, line, ca }
let encounterToken = null;           // the latest pick, so a slow download for an older pick is dropped

async function loadConjunctions() {
  if (!conjBox.open || !conjPanel) return;
  const mode = conjPanel.mode.value;
  const forFocus = mode === 'FOCUS';
  if (forFocus && !focus) { conjPanel.message('Waiting for the satellite in focus…'); return; }
  const query = forFocus ? { catnr: focus.info.id, order: 'TCA', max: 50 } : { order: mode, max: 50 };
  const key = `${query.order}:${query.catnr ?? ''}`;
  if (conjLoaded?.key === key && Date.now() - conjLoaded.at < CONJ_RELOAD_MS) return;
  if (conjLoaded?.key !== key) conjPanel.message('Asking SOCRATES…');   // a new list (a reload keeps the old one showing)
  conjLoaded = { key, at: Date.now() };
  try {
    const { records, stale } = await socrates.fetchConjunctions(query);
    if (conjLoaded?.key !== key) return;            // the choice changed meanwhile
    conjPanel.show(records, { now: clock.now(), stale, focusLabel: forFocus ? focus.info.label : null });
  } catch (err) {
    if (conjLoaded?.key === key) conjPanel.message(`Could not read SOCRATES (${err.message}). It will be tried again later.`);
    console.error('SOCRATES:', err);
  }
}

// A ring that keeps its size on screen, for the meeting point.
function ringTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.strokeStyle = '#fff'; g.lineWidth = 5;
  g.beginPath(); g.arc(32, 32, 26, 0, 2 * Math.PI); g.stroke();
  return new THREE.CanvasTexture(c);
}

function clearEncounter() {
  encounterToken = null;
  if (!encounter) return;
  for (const v of encounter.views) v.dispose();
  for (const o of [encounter.marker, encounter.line]) { o.removeFromParent(); o.geometry?.dispose(); o.material.map?.dispose(); o.material.dispose(); }
  encounter = null;
}

async function pickConjunction(c) {
  clearEncounter();
  const token = {};
  encounterToken = token;
  // The orbit data SOCRATES used, and the newest: one small request each, saved 2 h.
  const [used, newA, newB] = await Promise.all([
    socrates.fetchConjunctionData(c.a.id, c.b.id).then((r) => r.records).catch((err) => { console.warn('SOCRATES data:', err); return null; }),
    ...[c.a.id, c.b.id].map((id) => fetchGP({ CATNR: id }, { allowEmpty: true }).then((r) => r.records[0] ?? null).catch(() => null)),
  ]);
  if (encounterToken !== token) return;
  const pair = (a, b) => (a && b ? [new Satellite(a), new Satellite(b)] : null);
  const satsOld = pair(used?.find((r) => r.NORAD_CAT_ID === c.a.id), used?.find((r) => r.NORAD_CAT_ID === c.b.id));
  const satsNew = pair(newA, newB);
  const approach = (sats) => sats && closestApproach(sats[0].satrec, sats[1].satrec, c.tca.getTime());
  const old = approach(satsOld), latest = approach(satsNew);
  const sats = latest ? satsNew : satsOld;
  const ca = latest ?? old;
  if (sats && ca) showEncounter(c, sats, ca);
  conjPanel.analysis(c, {
    old, latest,
    newEpochs: satsNew?.map((s) => s.epoch) ?? null,
    live: sats ? (now) => liveDistance(sats, now) : null,
  });
}

// How far apart they are now, and whether closing or separating (the range rate: r . v / |r|).
function liveDistance([A, B], now) {
  const a = A.stateAt(now), b = B.stateAt(now);
  if (!a || !b) return null;
  const r = { x: b.position.x - a.position.x, y: b.position.y - a.position.y, z: b.position.z - a.position.z };
  const v = { x: b.velocity.x - a.velocity.x, y: b.velocity.y - a.velocity.y, z: b.velocity.z - a.velocity.z };
  const rangeKm = Math.hypot(r.x, r.y, r.z);
  const rate = (r.x * v.x + r.y * v.y + r.z * v.z) / rangeKm;
  return { rangeKm, rateKmS: Math.abs(rate), closing: rate < 0 };
}

function showEncounter(c, sats, ca) {
  const views = [[sats[0], c.a, 0xff6b6b], [sats[1], c.b, 0x4dabf7]].map(([sat, o, color]) => {
    const v = new SatelliteView(scene, sat, labelLayer, { color, label: o.name, showOrbit: true });
    v.update(clock.now());
    return v;
  });
  const marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTexture(), color: 0xffd166, transparent: true, depthWrite: false, sizeAttenuation: false }));
  marker.scale.setScalar(0.05);
  marker.position.fromArray(toSceneXYZ(ca.a.r));
  marker.renderOrder = 3;
  scene.add(marker);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
    new THREE.LineBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.8, depthWrite: false }));
  line.visible = false;
  scene.add(line);
  encounter = { c, sats, views, marker, line, ca };
}

// Each frame: move both, and join them with a line in the last 15 minutes (it shortens to nothing at TCA).
function updateEncounter(now) {
  if (!encounter) return;
  for (const v of encounter.views) v.update(now);
  const [A, B] = encounter.views;
  const near = Math.abs(now - encounter.ca.ms) < 15 * 60 * 1000 && A.visible && B.visible;
  encounter.line.visible = near;
  if (near) {
    encounter.line.geometry.attributes.position.setXYZ(0, A.position.x, A.position.y, A.position.z);
    encounter.line.geometry.attributes.position.setXYZ(1, B.position.x, B.position.y, B.position.z);
    encounter.line.geometry.attributes.position.needsUpdate = true;
    encounter.line.geometry.computeBoundingSphere();
  }
}

// 90 s before, at real speed, looking straight down at the meeting point.
function watchConjunction(ca) {
  clock.jumpTo(new Date(ca.ms - 90 * 1000));
  clock.setSpeed(1);
  for (const b of document.querySelectorAll('#speed button')) b.classList.remove('on');
  setFollowing(false);
  if (encounter) camera.position.copy(encounter.marker.position).setLength(encounter.marker.position.length() + 0.9);
}

function openConjunctions() {
  if (!conjBox.open) { clearEncounter(); return; }
  loadConjCode().then(loadConjunctions).catch((err) => {
    conjBox.querySelector('.cj-run').textContent = `Could not load this panel (${err.message}). Close and open it to try again.`;
    console.error('Close-approaches panel:', err);
  });
}
conjBox.addEventListener('toggle', openConjunctions);
rememberOpen(conjBox);

function checkConjunctions(now) {
  if (!conjBox.open || !conjPanel) return;
  if (conjLoaded && Date.now() - conjLoaded.at > CONJ_RELOAD_MS) loadConjunctions();
  conjPanel.tick(now);
}
openConjunctions();

// ---------------------------------------------------------------- debris from past collisions
// Three break-ups (data/debris.js): pick one to draw its pieces still in orbit
// (a SwarmView, like Starlink, which fades back meanwhile) and see what became
// of the rest (debrisPanel.js). The code arrives when the panel first opens.
const debrisBox = document.getElementById('debris');
let debrisPanel = null;
let debrisLib = null;                // data/debris.js
let debris = null;                   // { event, view: SwarmView } on the globe
let debrisToken = null;              // the latest pick, so a slow download for an older pick is dropped
const loadDebrisCode = once(() => Promise.all([import('./ui/debrisPanel.js'), import('./data/debris.js')]).then(([ui, data]) => {
  debrisLib = data;
  debrisPanel = new ui.DebrisPanel(debrisBox, data.EVENTS, { onPick: (event) => showDebris(event) });
}));

async function showDebris(event) {
  if (debris?.event === event) return;
  clearDebris();
  const token = {};
  debrisToken = token;
  debrisPanel.loading(event);
  try {
    const d = await debrisLib.fetchDebris(event);
    if (debrisToken !== token) return;
    const colorOf = (r) => ({ color: debrisLib.partOf(event, r.OBJECT_NAME)?.part.color ?? 0xffffff });
    debris = { event, view: new SwarmView(scene, d.records, colorOf, { size: 3.5 }) };
    debris.view.update(clock.now());
    starlink?.setDim(true);
    debrisPanel.show(event, { ...d, now: clock.now() });
  } catch (err) {
    if (debrisToken !== token) return;
    debrisPanel.message(err.status === 403
      ? 'CelesTrak allows each download once every 2 hours per network, and this one has already been used from yours. Try again later.'
      : `Could not download the pieces (${err.message}). Choose it again to retry.`);
    console.error('Debris:', err);
  }
}

function clearDebris() {
  debrisToken = null;
  if (!debris) return;
  if (picked?.swarm === debris.view) pick(null);
  debris.view.dispose();
  debris = null;
  starlink?.setDim(false);
}

function openDebris() {
  if (!debrisBox.open) { clearDebris(); debrisPanel?.clear(); return; }
  loadDebrisCode().catch((err) => {
    debrisBox.querySelector('.db-text').textContent = `Could not load this panel (${err.message}). Close and open it to try again.`;
    console.error('Debris panel:', err);
  });
}
debrisBox.addEventListener('toggle', openDebris);
rememberOpen(debrisBox);
openDebris();

// ---------------------------------------------------------------- your sky (the round chart)
// The star catalogue (5,080 stars) arrives just after the globe, with the
// chart and the stars behind the globe; passes then get their landmarks.
const skyBox = document.getElementById('sky');
let skyLib = null;                   // { nightSky, landmarkNear } (nightSky.js)
let skyChart = null;
const loadSky = once(() => Promise.all([import('./astro/nightSky.js'), import('./ui/skyChart.js'), import('./scene/stars.js')])
  .then(([night, chart, stars]) => {
    skyLib = night;
    skyChart = new chart.SkyChart(document.getElementById('sky-canvas'));
    scene.add(stars.starfield(new Date()));
    passWindow = null;                // re-plan, with "right by Mizar" this time
  }));
rememberOpen(skyBox);
const skyNow = document.getElementById('sky-now');
let skyPath = null;                  // { key, points, ... }: the drawn pass, kept until the pass changes
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

// Hover over the chart to name what's there.
const skyCanvas = document.getElementById('sky-canvas');
skyCanvas.addEventListener('pointermove', (e) => {
  if (!skyChart) return;
  const box = skyCanvas.getBoundingClientRect();
  const text = skyChart.hitTest(e.clientX - box.left, e.clientY - box.top);
  tooltip.hidden = !text;
  if (text) {
    tooltip.textContent = text;
    // Keep it on screen: the chart is at the right edge, so show the tip to the left of the pointer.
    tooltip.style.transform = `translate(calc(${e.clientX - 12}px - 100%), ${e.clientY + 12}px)`;
  }
});
skyCanvas.addEventListener('pointerleave', () => { tooltip.hidden = true; });

// The pass to draw: the one happening now, else the next one you can see, else the next one at all.
function passToDraw(now) {
  const passes = passesPanel.passes ?? [];
  return passes.find((p) => p.rise.time <= now && now <= p.set.time)
    ?? passes.find((p) => p.visible && p.visible.end.time > now)
    ?? passes.find((p) => p.set.time > now);
}

// Sample a pass from rise to set (about 150 points, at least every 10 s).
function samplePass(pass, sat) {
  const t0 = pass.rise.time.getTime(), t1 = pass.set.time.getTime();
  const step = Math.max(10000, (t1 - t0) / 150);
  const points = [];
  for (let t = t0; t <= t1 + 1; t += step) {
    const s = skyAt(sat, observer, new Date(Math.min(t, t1)));
    if (s) points.push({ az: s.az, el: s.el, visible: s.visible });
  }
  return points;
}

function updateSky(now, gmstRad) {
  if (!skyBox.open || !skyChart) return;                        // folded away: skip the work
  if (!observer) {
    skyChart.draw({ message: 'Share your location, or type it in on the left, to see your sky.' });
    skyNow.textContent = '';
    return;
  }
  const sats = [];
  for (const { info, view } of tracked.values()) {
    if (!view) continue;
    const s = skyAt(view.sat, observer, now);
    if (s && s.el > 0) sats.push({ label: info.label, color: info.color, az: s.az, el: s.el, focus: focus?.info === info, sunlit: s.sunlit, mag: s.mag, sunEl: s.sunEl });
  }
  let path = null;
  const pass = focus && passToDraw(now);
  if (pass) {
    const key = `${focus.info.key}:${pass.rise.time.getTime()}`;
    if (skyPath?.key !== key) skyPath = { key, points: samplePass(pass, focus.view.sat) };
    path = { points: skyPath.points, color: focus.info.color, startTime: pass.visible?.start.time };
  }
  let starlinks = null;
  if (starlink?.ready && starlink.points.visible && starlink.lit) {
    const { azEl, index } = swarmInSky(starlink.positionAttr.array, observer, gmstRad, 0);
    starlinks = { azEl, lit: index.map((i) => starlink.lit[i] === 1) };
  }
  skyChart.draw({ sun: sunLook(observer, now), path, sats, starlinks, night: skyLib.nightSky(observer, now, { starLimit: 5 }) });

  // One line in words about the satellite in focus.
  if (!focus) { skyNow.textContent = ''; return; }
  const label = focus.info.label;
  const here = sats.find((s) => s.focus);
  if (here) {
    // Brightness only means something when it's lit and the sky is dark enough to see it.
    const bright = here.mag != null && here.sunEl <= -6 ? `, magnitude ${fmtMag(here.mag)}` : '';
    skyNow.textContent = `${label} now: ${compass(here.az).long}, ${Math.round(here.el)}° up, ${here.sunlit ? 'sunlit' : 'in Earth’s shadow'}${bright}`;
    skyNow.style.color = '#' + focus.info.color.toString(16).padStart(6, '0');
  } else {
    skyNow.style.color = '';
    skyNow.textContent = pass
      ? `${label} is below your horizon. Next up at ${timeFmt.format(pass.rise.time)}, rising in the ${compass(pass.rise.az).long}.`
      : `${label} is below your horizon.`;
  }
}

// ---------------------------------------------------------------- time controls + HUD
for (const button of document.querySelectorAll('#speed button')) {
  button.addEventListener('click', () => {
    const speed = Number(button.dataset.speed);
    if (speed === 1) clock.live(); else clock.setSpeed(speed);
    for (const b of document.querySelectorAll('#speed button')) b.classList.toggle('on', b === button);
  });
}

const hud = {
  time: document.getElementById('hud-time'),
  gmst: document.getElementById('hud-gmst'),
  subsolar: document.getElementById('hud-subsolar'),
};
const fmtLat = (d) => `${Math.abs(d).toFixed(1)}°${d >= 0 ? 'N' : 'S'}`;
const fmtLon = (d) => `${Math.abs(d).toFixed(1)}°${d >= 0 ? 'E' : 'W'}`;
let lastHud = 0;

function updateHud(now, gmstRad) {
  hud.time.textContent = now.toISOString().replace('T', ' ').slice(0, 19);
  const gmstDeg = THREE.MathUtils.radToDeg(gmstRad);
  hud.gmst.textContent = `${gmstDeg.toFixed(2)}°`;
  // The sub-solar point: latitude = the Sun's declination; longitude = how far
  // east of Greenwich the Sun's right ascension is (RA - GMST). Near 12:00 UTC
  // it should be close to longitude 0.
  const { ra, dec } = sunRaDec(now);
  const lon = ((ra - gmstDeg + 540) % 360) - 180;
  hud.subsolar.textContent = `${fmtLat(dec)}, ${fmtLon(lon)}`;

  if (starlink?.ready) {
    starlinkCount.textContent = `${nf.format(starlink.count)} Starlinks (${nf.format(starlink.litCount)} in sunlight)`;
  }
  if (focus) {
    const sat = focus.view.sat;
    const sp = sat.subpoint(now, gmstRad);
    if (sp) {
      focusCard.over.textContent = `${fmtLat(sp.lat)}, ${fmtLon(sp.lon)}`;
      focusCard.alt.textContent = `${Math.round(sp.altKm).toLocaleString()} km`;
      focusCard.speed.textContent = `${sp.speedKmS.toFixed(2)} km/s (${Math.round(sp.speedKmS * 3600).toLocaleString()} km/h)`;
    } else {
      focusCard.over.textContent = 'no position for this date';
    }
    // SGP4 is good to ~1 km at the epoch and drifts a few km a day after it.
    const age = sat.dataAgeHours(now);
    // (Some orbits are published for a moment slightly AHEAD: the epoch is then in the future.)
    focusCard.age.textContent = age < 0 ? `for ${(-age).toFixed(1)} h from now`
      : age < 48 ? `${age.toFixed(1)} h old` : `${(age / 24).toFixed(1)} days old (less accurate)`;
  }
}

// ---------------------------------------------------------------- choose a location
{
  const fromUrl = parsePlace(new URLSearchParams(location.search).get('loc') ?? '');
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(LOCATION_KEY)); } catch { /* ignore */ }
  if (fromUrl) setLocation(...fromUrl);
  else if (saved && Number.isFinite(saved.lat)) setLocation(saved.lat, saved.lon);
  else askBrowser();
}

// ---------------------------------------------------------------- frame loop
let lastFrame = 0;
function frame(t) {
  const dt = Math.min((t - lastFrame) / 1000, 0.1);
  lastFrame = t;
  const now = clock.now();
  const turn = gmst(now);
  globe.update(turn, sunInScene(now));
  for (const { view } of tracked.values()) view?.update(now);
  if (starlink) starlink.update(now);
  if (debris) debris.view.update(now);
  if (picked) picked.view.update(now);
  updateEncounter(now);
  followFocus(dt, now);
  if (t - lastHud > 250) { updateHud(now, turn); checkPasses(now); checkTransits(now); checkConjunctions(now); updateSky(now, turn); lastHud = t; }
  controls.update();
  renderer.render(scene, camera);
  for (const { view } of tracked.values()) view?.placeLabel(camera, innerWidth, innerHeight);
  if (picked) picked.view.placeLabel(camera, innerWidth, innerHeight);
  if (encounter) for (const v of encounter.views) v.placeLabel(camera, innerWidth, innerHeight);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
