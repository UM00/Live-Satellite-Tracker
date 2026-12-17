// passesPanel.js - "The ISS passes over you tonight at 19:42, look north-west."
//
// Shows the passes from passes.js in words: when, where to look, how high,
// and how bright (brightness.js). Passes of naked-eye satellites that would be
// too faint to notice (fainter than NOTICEABLE_MAGNITUDE) are left out and counted.
// Times are in the browser's own time zone; directions are compass points.

import { compass } from '../orbit/passes.js';
import { NOTICEABLE_MAGNITUDE, describeMagnitude, fmtMag } from '../orbit/brightness.js';

const MAX_LISTED = 8;
const WHY_IT_ENDS = {
  shadow: { word: 'fades out', title: 'It enters Earth’s shadow and fades away in mid-sky' },
  horizon: { word: 'sets', title: 'It sinks below 10° toward the horizon' },
  twilight: { word: 'lost in dawn', title: 'The sky gets too bright to see it' },
};

export class PassesPanel {
  /**
   * @param {HTMLElement} root  the panel's element
   * @param {(pass: object) => void} onPick  called when a pass is clicked
   */
  constructor(root, onPick) {
    this.root = root;
    this.onPick = onPick;
    this.headline = root.querySelector('.headline');
    this.list = root.querySelector('.list');
    this.note = root.querySelector('.note');
    this.title = root.querySelector('.passes-title');
    this.satName = 'ISS';
    this.passes = [];
    this.visiblePasses = [];
    this.timeFmt = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
    this.zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  }

  /**
   * Which satellite the panel is about. nakedEye = false adds "binoculars
   * needed"; null means unknown (no size published, so no brightness).
   */
  setSatellite(name, nakedEye) {
    this.satName = name;
    this.nakedEye = nakedEye;
    this.title.textContent = nakedEye ? `${name} passes you can see` : `When ${name} is in your sky, sunlit`;
  }

  /** A message instead of passes (no location yet, no data...). */
  message(text) {
    this.passes = this.visiblePasses = [];
    this.headline.textContent = text;
    this.headline.classList.remove('now');
    this.list.replaceChildren();
    this.note.textContent = '';
  }

  /**
   * @param {object[]} passes   from findPasses
   * @param {Date} now          the simulated moment the list was made for
   * @param {number} dataAgeHours  how old the orbit data is (accuracy note)
   * @param {number} days       how far ahead we looked
   */
  show(passes, now, dataAgeHours, days) {
    this.passes = passes;
    const seen = passes.filter((p) => p.visible && p.visible.end.time > now);
    // A naked-eye satellite low and far away, or seen with the Sun behind it, can be too faint to notice.
    const tooFaint = (p) => this.nakedEye && p.visible.brightest && p.visible.brightest.mag > NOTICEABLE_MAGNITUDE;
    this.visiblePasses = seen.filter((p) => !tooFaint(p));
    const faint = seen.length - this.visiblePasses.length;
    this.list.replaceChildren(...this.visiblePasses.slice(0, MAX_LISTED).map((p) => this.item(p, now)));
    const hidden = passes.length - seen.length;
    this.note.textContent =
      (this.nakedEye ? ''
        : this.nakedEye === null ? `The catalogue gives no size for ${this.satName}, so how bright it looks is unknown: these are the times it is above you, sunlit, in a dark sky. `
        : `${this.satName} is too small or too far away to see with the naked eye: these are the times it is above you, sunlit, in a dark sky, for binoculars or a telescope. `) +
      `Times in ${this.zone.replace(/_/g, ' ')}. ` +
      `${hidden} other pass${hidden === 1 ? '' : 'es'} in the next ${days} days ${hidden === 1 ? 'is' : 'are'} in daylight, in Earth’s shadow or too low` +
      (faint ? `, and ${faint} would be too faint to notice (dimmer than magnitude ${fmtMag(NOTICEABLE_MAGNITUDE)}). ` : '. ') +
      `Brightness is an estimate, good to about ±1 magnitude (lower = brighter). ` +
      `Orbit data ${Math.abs(dataAgeHours).toFixed(0)} h ${dataAgeHours < 0 ? 'ahead' : 'old'}: later days are less exact (by up to a minute).`;
    if (!this.visiblePasses.length) {
      this.headline.textContent = passes.length
        ? `No visible ${this.satName} passes in the next ${days} days: it crosses your sky only in daylight, in Earth’s shadow or too low. Its timing shifts over a few weeks.`
        : `${this.satName} doesn’t rise above your horizon in the next ${days} days from this location.`;
      this.headline.classList.remove('now');
    }
    this.tick(now);
  }

  /** Refresh the headline (called a few times a second: "visible NOW" can change). */
  tick(now) {
    const next = this.visiblePasses.find((p) => p.visible.end.time > now);
    if (!next) return;
    const v = next.visible;
    const isNow = v.start.time <= now;
    this.headline.classList.toggle('now', isNow);
    if (isNow) {
      this.headline.textContent = `Visible now! Look ${compass(v.top.az).long}, ${Math.round(v.top.el)}° up at its highest.`;
    } else {
      const b = v.brightest;
      const bright = b ? ` ${capital(describeMagnitude(b.mag))} (magnitude ${fmtMag(b.mag)}).` : '';
      const near = v.startNear ? `, ${v.startNear}` : '';
      this.headline.textContent = `${dayWords(v.start.time, now, v.dawn)} at ${this.timeFmt.format(v.start.time)}, look ${compass(v.start.az).long}${near}.${bright}`;
    }
    for (const li of this.list.children) li.classList.toggle('now', li.pass === next && isNow);
  }

  item(pass, now) {
    const v = pass.visible;
    const li = document.createElement('li');
    li.pass = pass;
    const minutes = Math.max(1, Math.round((v.end.time - v.start.time) / 60000));
    li.innerHTML = `
      <button type="button">
        <span class="when"><b>${this.timeFmt.format(v.start.time)}</b> ${dayWords(v.start.time, now, v.dawn, 'short')}</span>
        <span class="len">${minutes} min · ${Math.round(v.top.el)}°${v.brightest
          ? ` · <span class="mag${v.brightest.mag <= -1.8 ? ' bright' : ''}" title="Brightest: ${describeMagnitude(v.brightest.mag)}">${fmtMag(v.brightest.mag)}</span>` : ''}</span>
        <span class="path">
          appears <b>${compass(v.start.az).short}</b>
          → highest <b>${compass(v.top.az).short}</b>
          → <span title="${WHY_IT_ENDS[v.endReason].title}">${WHY_IT_ENDS[v.endReason].word}</span> <b>${compass(v.end.az).short}</b>
        </span>${v.topNear ? `
        <span class="near">at its highest: ${v.topNear}</span>` : ''}
      </button>`;
    li.querySelector('button').addEventListener('click', () => this.onPick(pass));
    li.querySelector('button').title = `Jump to this pass and follow ${this.satName}`;
    return li;
  }
}

// "Tonight", "Tomorrow before dawn", "Wednesday evening"... The DAY is the
// browser's calendar day; dawn/evening comes from the Sun at the observer's place.
function dayWords(date, now, dawn, weekday = 'long') {
  const days = Math.round((startOfDay(date) - startOfDay(now)) / 86400000);
  const part = dawn ? 'before dawn' : 'evening';
  let words;
  if (days === 0) words = dawn ? 'today before dawn' : 'tonight';
  else if (days === 1) words = `tomorrow ${part}`;
  else words = `${date.toLocaleDateString(undefined, { weekday })} ${part}`;
  return words[0].toUpperCase() + words.slice(1);
}

const capital = (t) => t[0].toUpperCase() + t.slice(1);

function startOfDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}
