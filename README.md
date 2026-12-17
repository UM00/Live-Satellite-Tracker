# Live Satellite Tracker

The ISS, Hubble and thousands of Starlink satellites, drawn where they are right now, plus
predictions like "the ISS passes over you tonight at 19:42, look north-west". Orbit data from
[CelesTrak](https://celestrak.org); positions from the SGP4 orbit model.

```powershell
npm install
npm run dev        # http://localhost:5173
npm test           # astronomy vs Meeus' worked examples; SGP4 vs Python sgp4; passes vs Skyfield
```

Address options, which can be combined:

```
?loc=51.48,-0.01            observer location (otherwise: saved, or the browser asks)
?at=2026-12-15T06:28Z       start the clock at another moment
?sat=hubble                 put a famous satellite in focus (keys in src/orbit/famous.js)
?sat=33591                  ...or any object, by catalogue number (here NOAA 19)
?follow=chandra             ...and ride along with it
```

Your location stays in the browser (localStorage); nothing is sent anywhere.

Testing with headless Edge: use a persistent `--user-data-dir`, otherwise every run starts with an
empty cache and downloads from CelesTrak again. Use `--timeout`, not `--virtual-time-budget`: virtual
time starves the Web Worker, and the Starlink dots never appear.

## How it's laid out

| File | What it does |
|---|---|
| `src/astro/sidereal.js` | GMST: how far Earth has turned (ported from the Solar System Simulator) |
| `src/astro/sun.js` | The Sun's direction (Meeus ch. 25 with aberration and nutation, ~0.006°, TEME frame) |
| `src/astro/frames.js` | ECI / ECEF / scene axes, and latitude-longitude → ECEF |
| `src/scene/globe.js` | Earth: day map, city lights, clouds, air; turned by GMST |
| `src/scene/looks.js` | Night-lights and atmosphere shaders (from the Solar System Simulator) |
| `src/clock.js` | Simulated time that can run faster than real time |
| `src/data/celestrak.js` | Orbit data (GP) and catalogue records (SATCAT) from CelesTrak, cached 2 h in the browser's Cache API (CelesTrak's rule) |
| `src/data/socrates.js` | SOCRATES close-approach predictions (HTML table) and the orbit data each used (CSV) |
| `src/data/catalog.js` | Search box input, result ranking, SATCAT codes in words, brightness guessed from radar size |
| `src/orbit/satellite.js` | One satellite: SGP4 position, ground point, data age (via `satellite.js`) |
| `src/scene/satelliteView.js` | Draws a satellite: glowing dot, name, one orbit ahead |
| `src/orbit/passes.js` | Your sky: azimuth/elevation, Sun height, Earth's shadow; finds passes and when they're visible |
| `src/orbit/brightness.js` | How bright a pass looks: standard magnitude + distance + phase angle (±1 mag) |
| `src/ui/skyChart.js` | "Your sky now": a round chart held overhead (N up, E left) with the stars, figures, Moon, planets, Sun, the pass path, satellites and Starlinks; hover to name anything |
| `src/astro/nightSky.js` | Stars, constellation figures, Moon and planets in your sky; "right by Vega" / "through the Big Dipper" landmarks for passes |
| `src/astro/constellations.js` | The 88 constellation names, stick figures (by Bayer letter) and traditional star names |
| `src/astro/precession.js` | Year-2000 catalogue positions → today's equator (IAU 1976 precession; ~0.37° by 2026) |
| `src/astro/moon.js` | The Moon (Meeus ch. 47, ELP-2000/82 series, ~3″ in SGP4's TEME frame), its phase; parallax from your spot |
| `src/astro/nutation.js` | Nutation, the TEME frame and Terrestrial Time: the small corrections a transit needs |
| `src/orbit/transits.js` | ISS crossing the Sun or Moon: the centre line on the ground, strip width, duration, where to go |
| `src/orbit/conjunction.js` | Closest approach of two satellites to microseconds, the miss in up/along/across, the encounter plane |
| `src/ui/conjunctionsPanel.js` | Close-approach list with countdowns, the worked-out approach, and the encounter-plane picture |
| `src/ui/searchPanel.js` | "Find any satellite": search on Enter, results list (names set as text, never HTML) |
| `src/ui/transitsPanel.js` | The crossings list, a telescope view of the disc, and a map of the strip (no map tiles: nothing leaves the browser) |
| `src/astro/planets.js` | Mercury to Saturn from JPL's Keplerian elements (Standish), with light time and magnitudes |
| `src/data/stars.json` | 5,080 stars to magnitude 6 from the Yale Bright Star Catalogue; made by `scripts/build-stars.mjs` |
| `src/scene/stars.js` | The real stars behind the globe (fixed in the ECI frame, so they never move) |
| `src/ui/passesPanel.js` | "Tonight at 19:42, look north-west": the passes in words |
| `src/orbit/famous.js` | The named satellites: ISS, Tiangong, Hubble, Chandra, Landsat 9, Terra, GPS III-1, GOES-18, Vanguard 1 |
| `src/orbit/starlink.js` | Starlink shells (by tilt and height); height from mean motion (Kepler's third law) |
| `src/orbit/swarm.worker.js` | SGP4 for all ~11,000 Starlinks on a background thread (~6 ms a step) |
| `src/scene/swarmView.js` | Draws them as one point cloud, dimmed in Earth's shadow; hover and click to identify |

The scene is the **inertial (ECI) frame**: the axes stay fixed against the stars and only the Earth
mesh turns. SGP4 gives satellite positions in this frame, so they can go into the scene directly.

Earth textures: Solar System Scope (CC BY 4.0), as in the Solar System Simulator.
Stars: the Yale Bright Star Catalogue, 5th edition (Hoffleit & Warren, catalogue V/50 at CDS VizieR),
converted from the Solar System Simulator's download with
`node scripts/build-stars.mjs "../Solar System Simulator/data/sky/bright_stars.json"`.

## Roadmap

1. ~~Globe with real rotation and day/night~~
2. ~~The ISS from CelesTrak + `satellite.js` (SGP4)~~
3. ~~Pass predictions for your location~~ (rise/set within 1 s of Skyfield; visible windows within 3 s)
4. ~~Thousands of Starlink satellites (Web Worker + one `THREE.Points`)~~
5. ~~Famous satellites, each with its own passes; high orbits viewed from above their plane~~
6. ~~Sky view from your location~~ (Sun direction within 0.05° of Skyfield)
7. ~~Brightness estimate for each pass~~ (phase angle within 0.02° of Skyfield)
8. ~~Stars, constellations, Moon and planets in the sky chart~~ (stars within 0.01°, planets 0.08°, Moon 0.2° of Skyfield)
9. ~~ISS crossing the Sun or Moon, and where to go to see it~~ (Skyfield: ISS within 6″ of the disc's centre on our
   centre line, durations within 0.01 s, strip edges within 0.3% of the disc's radius)
10. ~~Search any satellite by name, catalogue number or launch designator~~ (CelesTrak SATCAT, then GP for the one
   picked; up to 8 picks, kept in this browser)
11. ~~Close approaches between objects (CelesTrak SOCRATES)~~ (11 predictions replayed from SOCRATES's own orbit data:
   time within 1 ms, distance within 0.6 m, speed to 0.001 km/s; tests/fixtures/socrates holds that data)
