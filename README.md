<div align="center">

# 🛰️ Live Satellite Tracker

**See the ISS, Hubble and 11,000 Starlinks where they are right now,<br>and find out when to look up.**

![Three.js](https://img.shields.io/badge/Three.js-0.170-000?logo=threedotjs)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)
![Orbit model](https://img.shields.io/badge/orbits-SGP4-ffd166)
![Data](https://img.shields.io/badge/data-CelesTrak-2b5ea8)
[![Deploy](https://github.com/UM00/Live-Satellite-Tracker/actions/workflows/pages.yml/badge.svg)](https://github.com/UM00/Live-Satellite-Tracker/actions/workflows/pages.yml)

### [▶ Try it live](https://um00.github.io/Live-Satellite-Tracker/)

<img src="docs/images/hero.jpg" alt="The tracker: Earth at night with the ISS over London, thousands of Starlinks around it, a sky chart and a list of passes" width="100%">

<em>21 December, 06:29: the ISS crosses London before dawn, almost straight overhead and as bright as Venus.</em>

</div>

## What it does

- 🌍 **Live 3D globe** with real rotation, day and night, city lights and every Starlink
- 🔭 **Pass predictions** in plain words: *"05:40, look south-east, as bright as Venus"*
- ✨ **Your sky now**, with stars, constellations, planets and the satellite's path
- ☀️ **Sun and Moon crossings** of the ISS, and how far to travel to see one
- 🔎 **Search** for anything in the catalogue, down to old rocket stages
- 💥 **Close approaches** between objects in orbit, with a live countdown
- 🧩 **Debris clouds** from three famous break-ups, and how they spread round Earth

It all runs in your browser. There's no account or API key, and **your location never leaves your machine**.

## A quick tour

### Everything in motion

<img align="right" src="docs/images/orbit.gif" alt="Time-lapse of satellites orbiting Earth" width="340">

Each dot is a real Starlink, coloured by its orbital shell and dimmed when it enters Earth's shadow.
Point at one to name it, or click it to draw its orbit.

Speed time up to an hour per second, or press **Follow** to ride along with a satellite.

Famous ones are a click away: ISS, Tiangong, Hubble, Chandra, Landsat 9, Terra, a GPS satellite,
GOES-18, and Vanguard 1, which has been up there since 1958.

<em>Right: about 14 minutes of orbit.</em>

<br clear="both">

### Know where to look

<img align="left" src="docs/images/sky-chart.png" alt="Round sky chart with constellations, planets and the ISS path from west to east" width="340">

Hold the chart overhead: the centre is straight up and the edge is your horizon. (East is on the left
because you're looking up, not down.)

The line is the ISS's path, solid while you can see it. The list beside it uses the stars as signposts:
*"at its highest: right by Alioth"*.

Each pass comes with a time, directions, its height above the horizon and an estimated brightness.

<br clear="both">

### Catch the ISS crossing the Sun

<img align="right" src="docs/images/sun-transit.png" alt="The ISS crossing the Sun's disc, above a map of the strip on the ground where it is visible" width="340">

The crossing is over in seconds, and you can only see it from a strip a few kilometres to a few tens of
kilometres wide. The tracker finds the strip and tells you which way to go.

Here it's a 4.6-second crossing of the Sun, 169 km north-east of Greenwich.

> [!CAUTION]
> Never look at the Sun without a certified solar filter over the front of your telescope, camera or eyes.

<br clear="both">

### Watch a near miss

<img src="docs/images/close-approach.jpg" alt="Terra and Orbcomm FM118 converging on a ringed meeting point above the Pacific" width="100%">

Terra and an Orbcomm satellite, 86 seconds before they pass 4.9 km apart at **13.7 km/s**. The predictions
come from CelesTrak's SOCRATES. The tracker works each one out again from the newest orbit data, which is often
humbling: one "8 m" miss turned into 17 km a few hours later. Craft docked to the ISS and satellites flying in
formation are left out: they are always close, but never a near miss.

### See what a collision leaves behind

<img src="docs/images/debris.jpg" alt="The pieces of Fengyun-1C wrapped all the way round Earth, with re-entries per year and a Gabbard diagram" width="100%">

The 2,304 pieces of Fengyun-1C still in orbit, 19 years after China destroyed it with a missile. Pick a break-up
(Fengyun-1C, Iridium 33 and Cosmos 2251, or Cosmos 1408) to draw its pieces and see what became of them. Earth's
bulging equator turned their orbit planes at different rates until the cloud wrapped all the way round. The re-entries
per year rise and fall with the Sun's 11-year cycle. Cosmos 1408, broken up at 480 km, was 96% gone in two years.

### Find anything

<img align="left" src="docs/images/search.png" alt="Searching for Tiangong lists the station's three modules" width="300">

Search by name (`NOAA 19`), catalogue number (`25544`) or launch (`1998-067`).

The catalogue has its own names for things, so the tracker translates the common ones: Tiangong is "CSS" and
Hubble is "HST".

Whatever you pick gets the same treatment as the ISS: passes, sky chart, crossings and close approaches.

<br clear="both">

## Run it

Open **[um00.github.io/Live-Satellite-Tracker](https://um00.github.io/Live-Satellite-Tracker/)**, or run it yourself:

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
git clone https://github.com/UM00/Live-Satellite-Tracker.git
cd Live-Satellite-Tracker
npm install
npm run dev        # then open http://localhost:5173
```

Add these to the address, in any combination:

| Option | What it does |
|---|---|
| `?loc=51.48,-0.01` | Sets your location (otherwise it's the saved one, or the browser asks) |
| `?at=2026-12-21T06:29Z` | Starts the clock at another moment |
| `?sat=hubble` or `?sat=33591` | Focuses a famous satellite, or any object by catalogue number |
| `?follow=chandra` | Focuses it and rides along |

Try `?loc=51.48,-0.01&at=2026-12-21T06:29Z&follow=iss` for something close to the picture at the top.

## How it works

```mermaid
flowchart LR
    C[CelesTrak<br>orbit data] -->|saved for 2 h| S[SGP4<br>where is it?]
    S --> G[3D globe]
    S --> P{Above you?<br>Sunlit?<br>Dark sky?}
    L[Your location] --> P
    P --> L1[Passes and sky chart]
    S --> T[Lined up with<br>the Sun or Moon?]
    L --> T
    T --> M[Crossings map]
    K[SOCRATES<br>near misses] --> A[Closest approach]
    C --> A
    A --> G
```

Satellites aren't simulated step by step. **SGP4** is a formula: give it an orbit and a time, and it returns a position.
The scene is drawn in a frame fixed against the stars (ECI), so only the Earth mesh turns.

CelesTrak asks people not to download the same data more than once every 2 hours, so every answer is saved in the browser.

## How accurate is it?

Checked against independent tools, mainly [Skyfield](https://rhodesmill.org/skyfield/):

| What | Agreement |
|---|---|
| Rise and set times | within 1 s |
| When a pass is visible | within 3 s |
| Stars / planets | 0.01° / 0.08° |
| Moon | about 3″ |
| ISS on the Sun's or Moon's disc | within 6″ of the centre, seen from the predicted centre line |
| Crossing duration | within 0.01 s |
| Close approaches, replayed from SOCRATES's own data | within 1 ms and 0.6 m |

Those figures are for the maths. **Real satellites drift from their predictions** by a few km a day, and the ISS fires its
engines now and then. Check again on the day, above all before travelling to see a crossing. Brightness is an estimate,
good to about ±1 magnitude, or ±2 for satellites you search for.

Run the tests with `npm test`.

<details>
<summary><b>What each file does</b></summary>
<br>

| File | What it does |
|---|---|
| `src/astro/sidereal.js` | GMST: how far Earth has turned (ported from the Solar System Simulator) |
| `src/astro/sun.js` | The Sun's direction (Meeus ch. 25 with aberration and nutation, ~0.006°, TEME frame) |
| `src/astro/frames.js` | ECI / ECEF / scene axes, and latitude-longitude → ECEF |
| `src/scene/globe.js` | Earth: day map, city lights, clouds, air; turned by GMST |
| `src/scene/looks.js` | Night-lights and atmosphere shaders (from the Solar System Simulator) |
| `src/clock.js` | Simulated time that can run faster than real time |
| `src/data/celestrak.js` | Orbit data (GP) and catalogue records (SATCAT) from CelesTrak, cached 2 h in the browser's Cache API (CelesTrak's rule) |
| `src/data/debris.js` | The three break-ups, and their pieces: orbits (GP) and the full catalogue (SATCAT), matched by name |
| `src/data/csv.js` | Reads CelesTrak's CSV answers: Starlink comes as CSV, well under half the size of the JSON |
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
| `src/orbit/debris.js` | What became of the pieces: re-entries per year, orbit heights, how fast each plane turns (J2) |
| `src/orbit/conjunction.js` | Closest approach of two satellites to microseconds, the miss in up/along/across, the encounter plane |
| `src/ui/debrisPanel.js` | The debris panel: the story, the re-entries chart and the Gabbard diagram |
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

</details>

<details>
<summary><b>Notes for developers</b></summary>
<br>

- **Testing in headless Edge:** use a persistent `--user-data-dir`, otherwise every run starts with an empty cache and
  downloads from CelesTrak again. Use `--timeout`, not `--virtual-time-budget`: virtual time starves the Web Worker, and the
  Starlink dots never appear.
- **Rebuilding the star data:** `src/data/stars.json` was converted from the Solar System Simulator's download with
  `node scripts/build-stars.mjs "../Solar System Simulator/data/sky/bright_stars.json"`.
- **Test data:** `tests/fixtures/socrates` holds real SOCRATES answers and the orbit data behind them.
- **What loads when:** the globe, Three.js (in its own file) and the famous satellites come first. The star catalogue and
  then Starlink follow once the day map is on screen. The Sun/Moon crossings, close approaches and search panels each bring
  their own code with `import()` the first time they're opened. See the top of `src/main.js`.

</details>

## Credits

- Orbit data, catalogue and close approaches: [CelesTrak](https://celestrak.org) (Dr. T.S. Kelso)
- SGP4: [satellite.js](https://github.com/shashwatak/satellite-js)
- Earth textures: [Solar System Scope](https://www.solarsystemscope.com/textures/) (CC BY 4.0)
- Stars: Yale Bright Star Catalogue, 5th edition (Hoffleit & Warren, V/50 at CDS VizieR)
- Astronomy: Jean Meeus, *Astronomical Algorithms*; planet orbits from JPL (E. M. Standish)
