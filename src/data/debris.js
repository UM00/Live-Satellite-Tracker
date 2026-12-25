// debris.js - three break-ups that filled low orbit with pieces, and where to get them.
//
// For each event two downloads, both saved 2 h like all CelesTrak data:
//   the orbits (GP, as CSV) of the pieces STILL in orbit: CelesTrak keeps a
//     group for each of these break-ups, with the parent's main body;
//   the catalogue (SATCAT) of the launch the parent came from: EVERY piece
//     ever tracked, with the date it fell back (DECAY_DATE) if it has.
// The catalogue by launch also lists that launch's other satellites (the
// other Iridiums) and other debris (rocket pieces), so pieces are matched by
// name: "FENGYUN 1C DEB", not "CZ-4B DEB".

import { fetchGPcsv, fetchSatcat } from './celestrak.js';

export const EVENTS = [
  {
    key: 'fengyun',
    name: 'Fengyun-1C',
    title: 'Fengyun-1C anti-satellite test',
    date: '2007-01-11',
    heightKm: 865,
    story: 'China destroyed its own old weather satellite with a missile launched from the ground, '
      + 'at 865 km, to test an anti-satellite weapon. It made more tracked debris than any other event before or since, '
      + 'high enough that most of it will stay up for decades.',
    groups: ['fengyun-1c-debris'],
    launches: ['1999-025'],
    parts: [{ label: 'Fengyun-1C', parent: 'FENGYUN 1C', debris: 'FENGYUN 1C DEB', color: 0xff8787 }],
  },
  {
    key: 'iridium-cosmos',
    name: 'Iridium 33 and Cosmos 2251',
    title: 'Iridium 33 and Cosmos 2251 collide',
    date: '2009-02-10',
    heightKm: 789,
    story: 'The first accidental collision between two whole satellites: a working Iridium phone satellite '
      + 'and a dead Russian Cosmos hit each other at 11.7 km/s, 789 km above Siberia. Nobody was steering out of the way: '
      + 'close approaches like this one were predicted, but not to within a few hundred metres.',
    groups: ['iridium-33-debris', 'cosmos-2251-debris'],
    launches: ['1997-051', '1993-036'],
    parts: [
      { label: 'Iridium 33', parent: 'IRIDIUM 33', debris: 'IRIDIUM 33 DEB', color: 0x74c0fc },
      { label: 'Cosmos 2251', parent: 'COSMOS 2251', debris: 'COSMOS 2251 DEB', color: 0xffa94d },
    ],
  },
  {
    key: 'cosmos-1408',
    name: 'Cosmos 1408',
    title: 'Cosmos 1408 anti-satellite test',
    date: '2021-11-15',
    heightKm: 480,
    story: 'Russia destroyed a dead spy satellite with a missile, at 480 km, close to the height of the ISS: '
      + 'the station\'s crew sheltered in their spacecraft while the cloud passed. So low, the air is thick enough '
      + 'to pull pieces down within a few years: compare the other two.',
    groups: ['cosmos-1408-debris'],
    launches: ['1982-092'],
    parts: [{ label: 'Cosmos 1408', parent: 'COSMOS 1408', debris: 'COSMOS 1408 DEB', color: 0xb197fc }],
  },
];

/** The part of the event a catalogued name belongs to ({ part, isParent }), or null. */
export function partOf(event, name) {
  for (const part of event.parts) {
    if (name === part.debris) return { part, isParent: false };
    if (name === part.parent) return { part, isParent: true };
  }
  return null;
}

/**
 * Everything about one event: the pieces still in orbit (with their orbits)
 * and every piece ever catalogued.
 * @returns {Promise<{records: object[], catalogue: object[], stale: boolean}>}
 */
export async function fetchDebris(event) {
  const [orbits, catalogues] = await Promise.all([
    Promise.all(event.groups.map((g) => fetchGPcsv({ GROUP: g }))),
    Promise.all(event.launches.map((l) => fetchSatcat({ INTDES: l }))),
  ]);
  const ours = (r) => partOf(event, r.OBJECT_NAME) != null;
  return {
    records: orbits.flatMap((o) => o.records).filter(ours),
    catalogue: catalogues.flatMap((c) => c.records).filter(ours),
    stale: [...orbits, ...catalogues].some((x) => x.stale),
  };
}
