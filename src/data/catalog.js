// catalog.js - finding any object in CelesTrak's satellite catalogue (SATCAT).
//
// Every object tracked in orbit gets a NORAD catalogue number, in the order
// they were found: 1 is the rocket that launched Sputnik, 25544 the ISS's
// first module. New numbers now have six digits (e.g. 101286, a 2026 rocket
// stage). Many entries are no longer up: they "decayed", fell back and burned
// up. Of those still up, roughly half are working satellites; the rest are
// dead satellites, spent rocket stages and debris.
//
// The search goes in two steps:
//   1. SATCAT (fetchSatcat): what each match IS. Type, owner, launch, whether
//      it has come down. Small records, so a list of hundreds is quick.
//   2. GP (fetchGP), only for the one you pick: its current orbit for SGP4.
//
// CelesTrak's names are its own, often not the ones in the news: the Chinese
// station is "CSS (TIANHE)", Hubble is "HST". A few common names are
// translated below, and the note says so, so you learn the catalogue's name.

// ---------------------------------------------------------------- what you typed
const ALIASES = new Map([
  ...['TIANGONG', 'CHINA SPACE STATION', 'CHINESE SPACE STATION'].map((k) => [k, {
    name: 'CSS',
    note: 'The catalogue calls Tiangong "CSS" (China Space Station): Tianhe is the core module, and Wentian and Mengtian are docked to it.',
  }]),
  ...['HUBBLE', 'HUBBLE SPACE TELESCOPE'].map((k) => [k, { name: 'HST', note: 'The catalogue calls Hubble "HST".' }]),
  ...['INTERNATIONAL SPACE STATION', 'SPACE STATION'].map((k) => [k, {
    name: 'ISS', note: 'The ISS is catalogued under its first module: "ISS (ZARYA)".',
  }]),
  ...['JAMES WEBB', 'WEBB', 'JAMES WEBB SPACE TELESCOPE'].map((k) => [k, { name: 'JWST', note: 'The catalogue calls Webb "JWST".' }]),
]);

// Names in the catalogue use only these characters. Anything else would just
// earn an error from CelesTrak, which blocks clients that cause many errors.
const NAME_CHARS = /^[A-Z0-9 \-/().+&'_]+$/;

/**
 * What a search box entry means.
 *   "25544" or "101286"  -> catalogue number
 *   "1998-067" or "1998-067A" -> international designator (launch year,
 *       launch number that year, and a letter for each piece of it)
 *   anything else -> part of a name, at least 3 characters
 * @returns {{by:string, query:object, label:string, exact?:string, note?:string} | {error:string}}
 */
export function parseQuery(text) {
  const t = String(text).trim().replace(/\s+/g, ' ').toUpperCase().replace(/^#/, '');
  if (!t) return { error: 'Type a name or a catalogue number.' };
  if (/^\d{1,9}$/.test(t)) {
    const n = String(Number(t));
    return { by: 'number', query: { CATNR: n }, label: `catalogue number ${n}` };
  }
  if (/^\d{4}-\d{3}[A-Z]{0,3}$/.test(t)) return { by: 'launch', query: { INTDES: t }, label: `launch ${t}` };
  const alias = ALIASES.get(t);
  if (alias) return { by: 'name', query: { NAME: alias.name }, label: `"${alias.name}"`, exact: alias.name, note: alias.note };
  if (t.length < 3) return { error: 'Type at least 3 characters of the name, or a catalogue number.' };
  if (!NAME_CHARS.test(t)) return { error: 'Catalogue names use only letters, digits, spaces and - / ( ) . +' };
  return { by: 'name', query: { NAME: t }, label: `"${t}"`, exact: t };
}

// ---------------------------------------------------------------- putting the best first
const WORKING = new Set(['+', 'P', 'B', 'S', 'X']);
const TYPE_ORDER = { PAY: 0, 'R/B': 1, DEB: 2 };

/**
 * Sorted for a person looking for one thing: an exact name first, then what is
 * still up and going round Earth, then satellites before rocket stages before
 * debris, working ones first, and oldest first within that.
 */
export function rankResults(records, exact = '') {
  const key = (r) => {
    const name = r.OBJECT_NAME.toUpperCase();
    return [
      name === exact || name.startsWith(`${exact} (`) ? 0 : 1,
      r.DECAY_DATE ? 1 : 0,
      onEarthOrbit(r) ? 0 : 1,
      name.startsWith(exact) ? 0 : 1,
      TYPE_ORDER[r.OBJECT_TYPE] ?? 3,
      WORKING.has(r.OPS_STATUS_CODE) ? 0 : 1,
      Number(r.NORAD_CAT_ID),
    ];
  };
  const keyed = records.map((r) => [key(r), r]);
  keyed.sort(([a], [b]) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; });
  return keyed.map(([, r]) => r);
}

/**
 * Still in orbit around Earth (so SGP4 can follow it)? ORBIT_CENTER is "EA"
 * for Earth, or for a docked module the catalogue number of the spacecraft it
 * is docked to (Wentian: "48274", Tianhe), which is itself going round Earth.
 * Others: "EL2" (the Sun-Earth L2 point, e.g. Webb), "SU" (the Sun), "MO"...
 */
export function onEarthOrbit(r) {
  return !r.DECAY_DATE && (!r.ORBIT_CENTER || r.ORBIT_CENTER === 'EA' || /^\d+$/.test(r.ORBIT_CENTER));
}

const CENTRES = {
  SU: 'goes round the Sun', MO: 'goes round the Moon', MA: 'goes round Mars', VE: 'goes round Venus',
  EL1: 'near the Sun–Earth L1 point, 1.5 million km sunward', EL2: 'near the Sun–Earth L2 point, 1.5 million km out',
};

// ---------------------------------------------------------------- the codes in words
const TYPES = { PAY: 'satellite', 'R/B': 'rocket body', DEB: 'debris', UNK: 'unknown object' };
const STATUS = {
  '+': 'working', '-': 'not working', P: 'partly working', B: 'on standby', S: 'spare',
  X: 'extended mission', D: 'fallen back to Earth', '?': 'status unknown',
};
// Owner codes: mostly countries; a few are companies or groups.
const OWNERS = {
  US: 'USA', CIS: 'USSR / Russia', PRC: 'China', ESA: 'European Space Agency', JPN: 'Japan', IND: 'India',
  FR: 'France', UK: 'UK', GER: 'Germany', IT: 'Italy', CA: 'Canada', SPN: 'Spain', ISS: 'ISS partners',
  KOR: 'South Korea', NKOR: 'North Korea', IRAN: 'Iran', ISRA: 'Israel', PAKI: 'Pakistan', BRAZ: 'Brazil',
  ARGN: 'Argentina', AUS: 'Australia', TURK: 'Turkey', UAE: 'UAE', SAUD: 'Saudi Arabia', INDO: 'Indonesia',
  SAFR: 'South Africa', NZ: 'New Zealand', LUXE: 'Luxembourg', NETH: 'Netherlands', SWED: 'Sweden',
  NOR: 'Norway', FIN: 'Finland', ROC: 'Taiwan', SING: 'Singapore', THAI: 'Thailand', MEX: 'Mexico',
  EGYP: 'Egypt', KAZ: 'Kazakhstan', UKR: 'Ukraine', VTNM: 'Vietnam', MALA: 'Malaysia', NIG: 'Nigeria',
  GLOB: 'Globalstar', IRID: 'Iridium', ORB: 'Orbcomm', SES: 'SES', ITSO: 'Intelsat', EUTE: 'Eutelsat',
  EUME: 'EUMETSAT', AB: 'Arabsat', IM: 'Inmarsat', O3B: 'O3b', TBD: 'owner not known',
};
const SITES = {
  AFETR: 'Cape Canaveral', AFWTR: 'Vandenberg', TYMSC: 'Baikonur', PKMTR: 'Plesetsk', KYMSC: 'Kapustin Yar',
  VOSTO: 'Vostochny', DLS: 'Dombarovsky', SVOB: 'Svobodny', JSC: 'Jiuquan', TAISC: 'Taiyuan', XSC: 'Xichang',
  WSC: 'Wenchang', YSLA: 'the Yellow Sea', FRGUI: 'Kourou', SRILR: 'Sriharikota', TNSTA: 'Tanegashima',
  KSCUT: 'Uchinoura', RLLB: 'Mahia, New Zealand', WLPIS: 'Wallops Island', SEAL: 'Sea Launch',
  NSC: 'Naro', SEMLS: 'Semnan', YAVNE: 'Palmachim', KWAJ: 'Kwajalein', SNMLP: 'San Marco', ERAS: 'an aircraft (air launch)',
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2021-04-29" -> "29 Apr 2021" */
export function fmtDay(iso) {
  const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(iso ?? '');
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : '';
}

/** Kind of orbit, from the lowest and highest points (km) and the period (minutes). */
export function orbitClass(perigeeKm, apogeeKm, periodMin) {
  if (apogeeKm - perigeeKm > 10000) return 'long, stretched orbit';
  if (Math.abs(periodMin - 1436) < 30 && apogeeKm - perigeeKm < 1500) return 'geostationary';
  if (apogeeKm < 2000) return 'low orbit';
  if (apogeeKm < 30000) return 'medium orbit';
  return 'high orbit';
}

/**
 * Standard magnitude (brightness at 1000 km, half lit: brightness.js) guessed
 * from the radar cross-section (RCS, m²): the size a radar sees. Brightness
 * goes with reflecting area, but radar and sunlight see shapes differently, so
 * this is a fit through two known points, the ISS (RCS 399 -> -1.8) and
 * Hubble (28 -> 2.2), not a law. It puts a typical 5 m² weather satellite at
 * +4.9 and a 0.05 m² piece of debris at +11.9: right to a magnitude or two.
 * @returns {number|null}  null if the catalogue gives no size
 */
export function stdMagFromRcs(rcs) {
  if (!(rcs > 0)) return null;
  const mag = 7.3 - 3.5 * Math.log10(rcs);
  return Math.round(Math.min(15, Math.max(-2, mag)) * 10) / 10;
}

/** Radar size in words. */
function sizeWords(rcs) {
  if (!(rcs > 0)) return '';
  const label = rcs >= 1 ? 'large' : rcs >= 0.1 ? 'medium' : 'small';
  return `radar size ${rcs >= 10 ? Math.round(rcs) : rcs.toPrecision(2)} m² (${label})`;
}

/**
 * The catalogue record in words, for the results list and the card.
 */
export function describe(r) {
  const type = TYPES[r.OBJECT_TYPE] ?? 'object';
  const owner = OWNERS[r.OWNER] ?? r.OWNER ?? '';
  const site = SITES[r.LAUNCH_SITE] ?? r.LAUNCH_SITE ?? '';
  const status = r.OBJECT_TYPE === 'PAY' ? STATUS[r.OPS_STATUS_CODE] ?? '' : '';
  const docked = r.ORBIT_TYPE === 'DOC';
  const dockedTo = /^\d+$/.test(r.ORBIT_CENTER ?? '') ? Number(r.ORBIT_CENTER) : null;
  let where = '';
  if (r.DECAY_DATE) where = `came down ${fmtDay(r.DECAY_DATE)}`;
  else if (!onEarthOrbit(r)) where = `not orbiting Earth: ${CENTRES[r.ORBIT_CENTER] ?? `centre ${r.ORBIT_CENTER}`}`;
  else if (r.PERIGEE != null && r.APOGEE != null && r.PERIOD) {
    const km = (x) => Math.round(x).toLocaleString('en');
    const height = Math.abs(r.APOGEE - r.PERIGEE) < 50 ? `${km((r.APOGEE + r.PERIGEE) / 2)} km up` : `${km(r.PERIGEE)}–${km(r.APOGEE)} km up`;
    where = `${height}, ${orbitClass(r.PERIGEE, r.APOGEE, r.PERIOD)}`;
  }
  return {
    id: Number(r.NORAD_CAT_ID),
    name: r.OBJECT_NAME,
    type, owner, site, status, docked, dockedTo, where,
    year: (r.LAUNCH_DATE ?? '').slice(0, 4),
    trackable: onEarthOrbit(r),
    size: sizeWords(r.RCS),
  };
}

/** A few sentences for the satellite card. */
export function aboutText(r) {
  const d = describe(r);
  const noun = d.type === 'debris' ? 'piece of debris' : d.type;
  const a = /^[aeiou]/.test(noun) ? 'An' : 'A';
  const parts = [`${a} ${noun}${d.owner ? ` (${d.owner})` : ''}, launched ${fmtDay(r.LAUNCH_DATE)}${d.site ? ` from ${d.site}` : ''}.`];
  if (d.status) parts.push(`${d.status[0].toUpperCase()}${d.status.slice(1)}.`);
  if (d.docked) parts.push(`Docked to ${d.dockedTo ? `catalogue number ${d.dockedTo}` : 'another spacecraft'}, so it moves with it.`);
  if (d.size) parts.push(`${d.size[0].toUpperCase()}${d.size.slice(1)}.`);
  parts.push(`International designator ${r.OBJECT_ID}.`);
  return parts.join(' ');
}
