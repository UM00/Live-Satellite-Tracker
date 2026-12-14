// clock.js - the simulation's "now", which can run faster than real time.
//
// Rather than adding dt every frame (which slowly drifts), the clock keeps an
// ANCHOR: "at real moment R, simulated time was S". Now = S + (real - R) x speed.
// Changing the speed just moves the anchor, so time never jumps.

export class SimClock {
  constructor() { this.live(); }

  /** The simulated moment, as a Date (UTC inside, like every Date). */
  now() {
    return new Date(this.anchorSim + (performance.now() - this.anchorReal) * this.speed);
  }

  setSpeed(speed) {
    this.anchorSim = this.now().getTime();
    this.anchorReal = performance.now();
    this.speed = speed;
  }

  /** Jump to a moment (a Date), keeping the current speed. */
  jumpTo(date) {
    this.anchorSim = date.getTime();
    this.anchorReal = performance.now();
  }

  /** Back to the real "now", at real speed. */
  live() {
    this.anchorSim = Date.now();
    this.anchorReal = performance.now();
    this.speed = 1;
  }
}
