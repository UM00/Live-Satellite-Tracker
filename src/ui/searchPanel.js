// searchPanel.js - the "Find any satellite" box: type, search, pick from a list.
//
// A search is one request to CelesTrak's catalogue (catalog.js), sent when you
// press Enter, not on every key: each new spelling would be a new request, and
// CelesTrak asks clients to keep requests few. Answers are saved for 2 hours
// (celestrak.js), so searching the same thing again costs nothing.
//
// Names in the list come from CelesTrak, so they are set as text, never as HTML.

import { fetchSatcat } from '../data/celestrak.js';
import { describe, parseQuery, rankResults } from '../data/catalog.js';

const MAX_SHOWN = 40;

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text != null) e.textContent = text;
  return e;
}

export class SearchPanel {
  /**
   * @param {HTMLFormElement} form   with an <input>
   * @param {HTMLElement} status     one line of feedback
   * @param {HTMLOListElement} list  the results
   * @param {(record: object) => void} onPick  a catalogue record was chosen
   */
  constructor(form, status, list, onPick) {
    this.input = form.querySelector('input');
    this.status = status;
    this.list = list;
    this.onPick = onPick;
    this.searchNo = 0;                 // so a slow answer to an old search is ignored
    form.addEventListener('submit', (e) => { e.preventDefault(); this.search(this.input.value); });
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { this.input.value = ''; this.clear(); }
    });
  }

  clear() {
    this.list.replaceChildren();
    this.say('');
  }

  /** One line under the box; `bad` shows it as a problem. */
  say(text, bad = false) {
    this.status.textContent = text;
    this.status.classList.toggle('bad', bad);
  }

  async search(text) {
    const q = parseQuery(text);
    if (q.error) { this.list.replaceChildren(); this.say(q.error, true); return; }
    const n = ++this.searchNo;
    this.say(`Asking CelesTrak's catalogue for ${q.label}…`);
    this.list.replaceChildren();
    let answer;
    try {
      answer = await fetchSatcat(q.query);
    } catch (err) {
      if (n === this.searchNo) this.say(`Could not reach CelesTrak (${err.message}). Try again in a while.`, true);
      return;
    }
    if (n !== this.searchNo) return;
    this.show(q, rankResults(answer.records, q.exact ?? ''), answer);
  }

  show(q, records, { stale }) {
    const up = records.filter((r) => describe(r).trackable);
    const words = [];
    if (q.note) words.push(q.note);
    if (!records.length) {
      words.push(q.by === 'name'
        ? `Nothing in the catalogue is called ${q.label}. Try part of the name, e.g. NOAA, METEOR, COSMOS 2251, or a catalogue number.`
        : `Nothing in the catalogue has ${q.label}.`);
    } else {
      words.push(`${records.length.toLocaleString()} ${records.length === 1 ? 'match' : 'matches'}, ${up.length.toLocaleString()} still in orbit.`);
      if (records.length > MAX_SHOWN) words.push(`Showing the first ${MAX_SHOWN}: type more of the name to narrow it.`);
    }
    if (stale) words.push('(Saved answer: CelesTrak could not be reached.)');
    this.say(words.join(' '), !records.length);

    this.list.replaceChildren(...records.slice(0, MAX_SHOWN).map((r) => this.item(r)));
    // A catalogue number names one object: if it can be followed, go straight to it.
    if (q.by === 'number' && up.length === 1) this.onPick(up[0]);
  }

  item(r) {
    const d = describe(r);
    const li = el('li', d.trackable ? '' : 'gone');
    const b = el('button');
    b.type = 'button';
    const top = el('span', 'name', d.name);
    top.append(el('span', 'id', ` #${d.id}`));
    const what = [d.type, d.owner, d.year].filter(Boolean).join(' · ');
    b.append(top, el('span', `kind ${d.type.replace(/\s/g, '-')}`, what));
    b.append(el('span', 'where', [d.where, d.status && d.status !== 'fallen back to Earth' ? d.status : ''].filter(Boolean).join(' · ')));
    if (d.trackable) {
      b.title = `Show ${d.name} on the globe and work out when it passes over you`;
      b.addEventListener('click', () => this.onPick(r));
    } else {
      b.disabled = true;
      b.title = r.DECAY_DATE ? 'No longer in orbit' : 'Not in orbit around Earth: SGP4 can only follow Earth satellites';
    }
    li.append(b);
    return li;
  }
}
