// famous.js - the well-known satellites shown by name.
//
// Each one shows a different kind of orbit:
//   low and crewed (ISS, Tiangong) - low, tilted (Hubble) - sun-synchronous
//   polar (Landsat, Terra) - medium (GPS) - geostationary (GOES) - long and
//   stretched (Chandra) - and the oldest of all (Vanguard 1).
//
// id: the NORAD catalogue number, which every tracked object gets in launch
//     order. CelesTrak looks satellites up by it.
// nakedEye: bright enough to see without binoculars on a good pass. The rest
//     are real and sunlit at the predicted times, but too small or too far away.
// stdMag: "standard magnitude", the brightness at 1000 km, half lit
//     (brightness.js). Rounded, approximate values: sources differ by up to a
//     magnitude, and real satellites turn and flash. Sanity check for each:
//     ISS -1.8 gives about -3.5 overhead at dusk, as observed; Tiangong is
//     about a quarter of the ISS's reflecting area (+1.5 mag); Hubble 2.2 gives
//     +1 to +2 on good passes, as observed; the rest scale with size and give
//     the +10 to +12 that high satellites show in telescopes.
// The facts in `about` are about each mission; anything about the ORBIT itself
// (height, period) is computed live from the orbit data instead of typed in.

export const FAMOUS = [
  {
    key: 'iss', stdMag: -1.8, id: 25544, label: 'ISS', name: 'International Space Station', color: 0xffd166, nakedEye: true,
    about: 'A crewed laboratory the size of a football pitch, with people aboard since November 2000. The brightest satellite in the sky.',
  },
  {
    key: 'tiangong', stdMag: -0.3, id: 48274, label: 'Tiangong', name: 'Tiangong space station', color: 0xff8fa3, nakedEye: true,
    about: 'China’s space station, crewed since 2021. Like the ISS, easy to see with the naked eye.',
  },
  {
    key: 'hubble', stdMag: 2.2, id: 20580, label: 'Hubble', name: 'Hubble Space Telescope', color: 0x9be7ff, nakedEye: true,
    about: 'Launched from the Space Shuttle in 1990. Its orbit is tilted only 28.5° to the equator, so from far north or south (beyond about 50°) it never rises above the horizon.',
  },
  {
    key: 'chandra', stdMag: 3.0, id: 25867, label: 'Chandra', name: 'Chandra X-ray Observatory', color: 0xc3a6ff, nakedEye: false,
    about: 'An X-ray telescope launched in 1999, on a long, stretched orbit that takes it about a third of the way to the Moon, far above the radiation belts.',
  },
  {
    key: 'landsat9', stdMag: 4.5, id: 49260, label: 'Landsat 9', name: 'Landsat 9', color: 0x8ce99a, nakedEye: false,
    about: 'Photographs Earth’s land from a polar, "sun-synchronous" orbit: it crosses the equator at the same local time every day, so its pictures are always lit the same way.',
  },
  {
    key: 'terra', stdMag: 4.0, id: 25994, label: 'Terra', name: 'Terra', color: 0x63e6be, nakedEye: false,
    about: 'NASA’s flagship Earth-observing satellite since 1999, measuring land, oceans, clouds and air pollution.',
  },
  {
    key: 'gps', stdMag: 4.5, id: 43873, label: 'GPS III-1', name: 'GPS III-1 "Vespucci"', color: 0xffc078, nakedEye: false,
    about: 'One of about 31 GPS satellites, going round twice a day. Your phone times signals from several at once to work out where it is.',
  },
  {
    key: 'goes18', stdMag: 3.5, id: 51850, label: 'GOES-18', name: 'GOES-18 weather satellite', color: 0xffa8a8, nakedEye: false,
    about: 'A US weather satellite in geostationary orbit: it goes round exactly once a day, as fast as Earth turns, so it stays above the same spot and watches the same half of the planet.',
  },
  {
    key: 'vanguard1', stdMag: 11.0, id: 5, label: 'Vanguard 1', name: 'Vanguard 1', color: 0xd0bfff, nakedEye: false,
    about: 'Launched in March 1958: the oldest human-made object still in orbit. A 16 cm ball, expected to stay up for centuries.',
  },
];
