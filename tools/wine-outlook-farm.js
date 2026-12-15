'use strict';

/**
 * The Wine Outlook farm: up to four Wine prefixes ("slots"), each with its own
 * virtual display and a warm Classic Outlook (or Word), rendering emails in
 * parallel. Zero npm dependencies.
 *
 * The farm only schedules: a driver does the Wine work (tools/wine-outlook/driver.js;
 * tests pass a fake one). Driver interface:
 *
 *   check()            → { ready, reason, engines: { word, outlook } }   (cheap, cached by the driver)
 *   start(slot)        → Promise: clone the golden prefix, start the display and the warm app
 *   render(slot, job)  → Promise<{ png: Buffer, headers: {} }>
 *                        an error with `slotBroken: true` means the slot is unusable
 *   stop(slot)         → Promise: kill everything of the slot and delete its prefix
 *   rssMb(slots)       → number: memory the slots use now (MB)
 *
 * Slots start lazily (one per waiting email, up to WINE_MAX_WORKERS), are
 * recycled after WINE_RECYCLE_AFTER renders or a hung job (the job is tried
 * once more on a fresh slot), and stop after WINE_IDLE_TTL_MS idle, so an
 * idle farm uses no memory.
 *
 * Outlook draws at the slot's DPI (96 or 120), so an Outlook job needs a slot
 * of its DPI; Word jobs take any slot (the PDF is rasterized at any DPI).
 */

const { EventEmitter } = require('events');
const fs = require('fs');
const os = require('os');
const path = require('path');

const DEFAULTS = {
  maxWorkers: 4,
  maxRssMb: 4500,
  minFreeMb: 700,
  idleTtlMs: 5 * 60e3,
  recycleAfter: 80,
  jobTimeoutMs: 15e3,
  maxQueue: 200,
  startBackoffMs: 5e3,
};

/** The farm's settings from the environment (`.env` values are passed in by the API). */
function farmConfig(env = process.env) {
  const num = (name, def, min, max) => {
    const n = Number(env[name]);
    return Number.isFinite(n) && n >= min ? Math.min(max, Math.floor(n)) : def;
  };
  const home = os.homedir();
  return {
    golden: env.WINE_GOLDEN_PREFIX || path.join(home, '.local/share/mahmail-outlook/golden'),
    workDir: env.WINE_WORK_DIR || path.join(home, '.cache/mahmail-wine'),
    maxWorkers: num('WINE_MAX_WORKERS', DEFAULTS.maxWorkers, 1, 8),
    maxRssMb: num('WINE_MAX_RSS_MB', DEFAULTS.maxRssMb, 0, 1e6),
    idleTtlMs: num('WINE_IDLE_TTL_MS', DEFAULTS.idleTtlMs, 5e3, 864e5),
    recycleAfter: num('WINE_RECYCLE_AFTER', DEFAULTS.recycleAfter, 1, 1e6),
    jobTimeoutMs: num('WINE_JOB_TIMEOUT_MS', DEFAULTS.jobTimeoutMs, 2e3, 6e5),
    startTimeoutMs: num('WINE_START_TIMEOUT_MS', 120e3, 5e3, 6e5),
  };
}

/** MemAvailable from /proc/meminfo, in MB (Infinity where unknown). */
function memAvailableMb() {
  try {
    const m = /^MemAvailable:\s+(\d+)\s+kB/m.exec(fs.readFileSync('/proc/meminfo', 'utf8'));
    return m ? Number(m[1]) / 1024 : Infinity;
  } catch {
    return Infinity;
  }
}

let seq = 0;
const nextId = () => `${Date.now().toString(36)}${(++seq).toString(36).padStart(3, '0')}`;

class Farm extends EventEmitter {
  /**
   * @param {object} o
   * @param {object} o.driver
   * @param {() => number} [o.now]
   * @param {() => number} [o.memAvailable] MB of free memory (spawn guard)
   */
  constructor({ driver, now = Date.now, memAvailable = memAvailableMb, timers = globalThis, ...opts } = {}) {
    super();
    if (!driver) throw new Error('The farm needs a driver');
    this.driver = driver;
    this.now = now;
    this.memAvailable = memAvailable;
    this.timers = timers;
    this.opts = { ...DEFAULTS, ...Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined)) };
    /** @type {Array<{ n: number, state: 'starting'|'idle'|'busy'|'stopping', dpi: number, jobs: number, errors: number, lastUsed: number }>} */
    this.slots = [];
    this.queue = [];
    this.closed = false;
    this.lastError = '';
    this.backoffUntil = 0;
    this.stats = { rendered: 0, failed: 0, recycled: 0, started: 0 };
    this.reaper = null;
  }

  get max() {
    return this.opts.maxWorkers;
  }

  /** Render one email. `job`: { mode: 'word'|'outlook', width, dpi, payload: Buffer }. */
  render(job) {
    if (this.closed) return Promise.reject(Object.assign(new Error('The render farm is shutting down.'), { status: 503 }));
    if (this.queue.length >= this.opts.maxQueue) return Promise.reject(Object.assign(new Error('The render farm is busy: try again in a minute.'), { status: 503 }));
    return new Promise((resolve, reject) => {
      this.queue.push({ ...job, id: job.id || nextId(), dpi: job.dpi === 120 ? 120 : 96, attempts: 0, queuedAt: this.now(), resolve, reject });
      this.armReaper();
      this.pump();
    });
  }

  /** The DPI a job needs its slot to have (Word: any). */
  static needsDpi(job) {
    return job.mode === 'word' ? 0 : job.dpi;
  }

  pickIdle(job) {
    const dpi = Farm.needsDpi(job);
    const idle = this.slots.filter((s) => s.state === 'idle' && (!dpi || s.dpi === dpi));
    // The most recently used one: the others can reach their idle timeout.
    return idle.sort((a, b) => b.lastUsed - a.lastUsed)[0] || null;
  }

  rssBlocked() {
    if (!this.slots.length) return false;
    if (this.memAvailable() < this.opts.minFreeMb) return true;
    if (!this.opts.maxRssMb) return false;
    try {
      return this.driver.rssMb(this.slots) >= this.opts.maxRssMb;
    } catch {
      return false;
    }
  }

  pump() {
    if (this.closed) return;
    // Hand waiting jobs to idle slots (a job a slot can't take lets the next one try).
    for (let i = 0; i < this.queue.length; ) {
      const slot = this.pickIdle(this.queue[i]);
      if (!slot) {
        i++;
        continue;
      }
      const [job] = this.queue.splice(i, 1);
      this.run(slot, job);
    }
    if (!this.queue.length) return;
    if (this.now() < this.backoffUntil) {
      this.timers.setTimeout(() => this.pump(), this.backoffUntil - this.now() + 10);
      return;
    }
    // Scale up: a new slot for each waiting job no starting slot will serve.
    const starting = this.slots.filter((s) => s.state === 'starting');
    const unserved = this.queue.filter((job) => {
      const dpi = Farm.needsDpi(job);
      const i = starting.findIndex((s) => !dpi || s.dpi === dpi);
      if (i < 0) return true;
      starting.splice(i, 1);
      return false;
    });
    for (const job of unserved) {
      if (this.slots.length >= this.max || this.rssBlocked()) break;
      this.startSlot(Farm.needsDpi(job) || 96);
    }
    // At capacity with an idle slot of the wrong DPI: restart it at the DPI that's waiting.
    if (this.slots.length >= this.max && unserved.length && !this.swapping && !this.slots.some((s) => s.state === 'starting')) {
      const idle = this.slots.find((s) => s.state === 'idle');
      if (idle) {
        const dpi = Farm.needsDpi(unserved[0]) || 96;
        this.swapping = true;
        this.retire(idle, 'dpi').then(() => {
          this.swapping = false;
          if (this.closed) return;
          if (this.slots.length < this.max) this.startSlot(dpi);
          this.pump();
        });
      }
    }
  }

  freeNumber() {
    for (let n = 1; ; n++) if (!this.slots.some((s) => s.n === n)) return n;
  }

  startSlot(dpi) {
    const slot = { n: this.freeNumber(), state: 'starting', dpi, jobs: 0, errors: 0, lastUsed: this.now(), startedAt: this.now() };
    this.slots.push(slot);
    this.stats.started++;
    this.emit('slot', { n: slot.n, state: 'starting', dpi });
    this.driver.start(slot).then(
      () => {
        if (this.closed || !this.slots.includes(slot)) return void this.driver.stop(slot).catch(() => undefined);
        slot.state = 'idle';
        slot.lastUsed = this.now();
        this.lastError = '';
        this.emit('slot', { n: slot.n, state: 'idle', dpi, ms: this.now() - slot.startedAt });
        this.pump();
      },
      (err) => {
        this.lastError = `Slot ${slot.n} didn't start: ${err.message}`;
        this.emit('error-log', this.lastError);
        this.drop(slot);
        this.driver.stop(slot).catch(() => undefined);
        this.backoffUntil = this.now() + this.opts.startBackoffMs;
        // Nothing else can serve the queue: tell the waiting emails now.
        if (!this.slots.length) this.failQueue(Object.assign(new Error(`Outlook didn't start under Wine: ${err.message}`), { status: 503 }));
        else this.pump();
      },
    );
    return slot;
  }

  drop(slot) {
    this.slots = this.slots.filter((s) => s !== slot);
  }

  /** Stop a slot (idle timeout, recycling, DPI swap). */
  retire(slot, why) {
    slot.state = 'stopping';
    this.emit('slot', { n: slot.n, state: 'stopping', why });
    if (why === 'recycle' || why === 'hung' || why === 'broken') this.stats.recycled++;
    return this.driver
      .stop(slot)
      .catch((err) => this.emit('error-log', `Slot ${slot.n} didn't stop cleanly: ${err.message}`))
      .then(() => this.drop(slot));
  }

  failQueue(err) {
    const q = this.queue;
    this.queue = [];
    for (const job of q) {
      this.stats.failed++;
      job.reject(err);
    }
  }

  run(slot, job) {
    slot.state = 'busy';
    job.attempts++;
    const started = this.now();
    let settled = false;
    const timer = this.timers.setTimeout(() => {
      if (settled) return;
      settled = true;
      this.emit('error-log', `Slot ${slot.n}: job ${job.id} hung for ${this.opts.jobTimeoutMs} ms, recycling`);
      this.retire(slot, 'hung').then(() => this.pump());
      this.retry(job, Object.assign(new Error('Outlook took too long to draw this email.'), { status: 504 }));
    }, this.opts.jobTimeoutMs);

    this.driver.render(slot, job).then(
      (out) => {
        if (settled) return;
        settled = true;
        this.timers.clearTimeout(timer);
        slot.jobs++;
        slot.errors = 0;
        this.stats.rendered++;
        job.resolve({ ...out, slot: slot.n, ms: this.now() - started, waitedMs: started - job.queuedAt });
        this.release(slot);
      },
      (err) => {
        if (settled) return;
        settled = true;
        this.timers.clearTimeout(timer);
        slot.jobs++;
        slot.errors++;
        if (err && err.slotBroken) {
          this.emit('error-log', `Slot ${slot.n} broke: ${err.message}`);
          this.retire(slot, 'broken').then(() => this.pump());
          this.retry(job, err);
          return;
        }
        this.stats.failed++;
        job.reject(err);
        // Twice in a row: the slot itself is suspect.
        slot.errors >= 2 ? this.retire(slot, 'broken').then(() => this.pump()) : this.release(slot);
      },
    );
  }

  /** A job whose slot failed: once more on another slot, else its error. */
  retry(job, err) {
    if (job.attempts < 2 && !this.closed) {
      this.queue.unshift(job);
      this.pump();
    } else {
      this.stats.failed++;
      job.reject(err);
    }
  }

  release(slot) {
    if (this.closed) return;
    slot.lastUsed = this.now();
    if (slot.jobs >= this.opts.recycleAfter) {
      this.retire(slot, 'recycle').then(() => this.pump());
      return;
    }
    slot.state = 'idle';
    this.pump();
  }

  /** Stop slots idle for longer than the TTL. Returns how many it stopped. */
  reap(now = this.now()) {
    let n = 0;
    for (const s of this.slots) {
      if (s.state === 'idle' && now - s.lastUsed >= this.opts.idleTtlMs) {
        this.retire(s, 'idle');
        n++;
      }
    }
    return n;
  }

  armReaper() {
    if (this.reaper || this.closed) return;
    const every = Math.max(1e3, Math.min(30e3, Math.floor(this.opts.idleTtlMs / 4)));
    this.reaper = this.timers.setInterval(() => {
      this.reap();
      // Nothing running or waiting: stop ticking until the next email.
      if (!this.slots.length && !this.queue.length) {
        this.timers.clearInterval(this.reaper);
        this.reaper = null;
      }
    }, every);
    if (this.reaper && typeof this.reaper.unref === 'function') this.reaper.unref();
  }

  status() {
    const count = (st) => this.slots.filter((s) => s.state === st).length;
    return {
      maxSlots: this.max,
      activeSlots: this.slots.filter((s) => s.state !== 'stopping').length,
      busySlots: count('busy'),
      startingSlots: count('starting'),
      queueDepth: this.queue.length,
      slots: this.slots.map((s) => ({ n: s.n, state: s.state, dpi: s.dpi, jobs: s.jobs })),
      lastError: this.lastError,
      stats: { ...this.stats },
    };
  }

  /** Stop everything (server shutdown). */
  async shutdown() {
    if (this.closed) return;
    this.closed = true;
    if (this.reaper) this.timers.clearInterval(this.reaper);
    this.reaper = null;
    this.failQueue(Object.assign(new Error('The render farm is shutting down.'), { status: 503 }));
    await Promise.all(this.slots.map((s) => this.driver.stop(s).catch(() => undefined)));
    this.slots = [];
  }
}

module.exports = { Farm, farmConfig, memAvailableMb, DEFAULTS };
