'use strict';

/**
 * The farm's Wine driver (see tools/wine-outlook-farm.js for the interface).
 *
 * A slot is a copy of the golden Office prefix made by setup-golden.sh:
 *
 *   ~/.local/share/mahmail-outlook/golden   read-only, made once
 *   ~/.cache/mahmail-wine/slot-<n>          `cp -a --reflink=always` (Btrfs: instant, no extra disk)
 *
 * Both must be on the same Btrfs volume; elsewhere the copy falls back to a
 * plain `cp -a` (slow, and as big as the prefix).
 *
 * Each slot runs its own Xvfb (`:101`…`:104`, 1024×10000 so the whole email
 * fits without scrolling), optionally openbox, and slot-helper.js under
 * Wine's cscript, which keeps Outlook (or Word) warm and takes jobs as files:
 *
 *   C:\mahmail\in\<id>.eml|.mht   the email (Outlook | Word)
 *   C:\mahmail\in\<id>.job        mode, width, dpi, file (key=value lines)
 *   C:\mahmail\out\<id>.done      kind=pdf + pdf=…   (Word, or Outlook printed)
 *                                 kind=rect + x y w h (Outlook's message body on the display)
 *   C:\mahmail\in\<id>.ack        Node captured the rect ("ok"), or wants it printed ("pdf")
 *
 * PDFs become PNGs with pdftoppm + ImageMagick; rects are cut straight off
 * the Xvfb screen with `import`. Both are trimmed to the email's height.
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const HELPER = path.join(__dirname, 'slot-helper.js');
const SCREEN = { width: 1024, height: 10000 };
/** Below the email's last row, this much background is kept. */
const TRIM_MARGIN = 16;

/** Find a program on PATH ('' if missing). */
function which(name, envPath = process.env.PATH || '') {
  for (const dir of envPath.split(':').filter(Boolean)) {
    const p = path.join(dir, name);
    try {
      fs.accessSync(p, fs.constants.X_OK);
      return p;
    } catch {
      // not here
    }
  }
  return '';
}

/** Run a program; resolves with stdout (Buffer). */
function run(cmd, args, { env, input, timeout = 60e3, cwd } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { env, cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    const out = [];
    const err = [];
    const timer = setTimeout(() => child.kill('SIGKILL'), timeout);
    child.stdout.on('data', (d) => out.push(d));
    child.stderr.on('data', (d) => err.length < 64 && err.push(d));
    child.on('error', (e) => (clearTimeout(timer), reject(e)));
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (code === 0) return resolve(Buffer.concat(out));
      const msg = Buffer.concat(err).toString('utf8').trim().split('\n').slice(-3).join(' ');
      reject(new Error(`${path.basename(cmd)} ${signal ? `was killed (${signal})` : `exited ${code}`}${msg ? `: ${msg}` : ''}`));
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(input);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const exists = (p) => {
  try {
    fs.accessSync(p);
    return true;
  } catch {
    return false;
  }
};

/** key=value lines (the helper's files). */
function parseKv(text) {
  const out = {};
  for (const line of String(text).split(/\r?\n/)) {
    const i = line.indexOf('=');
    if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}

/** The LogPixels (DPI) value in a prefix's user.reg text. */
function patchDpi(userReg, dpi) {
  const value = `"LogPixels"=dword:${dpi.toString(16).padStart(8, '0')}`;
  const lines = userReg.split('\n');
  const head = lines.findIndex((l) => /^\[Control Panel\\\\Desktop\]/.test(l));
  if (head < 0) return `${userReg.replace(/\n*$/, '\n')}\n[Control Panel\\\\Desktop] ${Math.floor(Date.now() / 1000)}\n${value}\n`;
  let end = lines.findIndex((l, i) => i > head && (l.startsWith('[') || l.trim() === ''));
  if (end < 0) end = lines.length;
  const at = lines.findIndex((l, i) => i > head && i < end && /^"LogPixels"=/.test(l));
  if (at >= 0) lines[at] = value;
  else lines.splice(end, 0, value);
  return lines.join('\n');
}

/** Is this process alive and named `name`? */
function aliveAs(pid, name) {
  try {
    return fs.readFileSync(`/proc/${pid}/comm`, 'utf8').trim() === name;
  } catch {
    return false;
  }
}

class WineDriver {
  constructor(cfg = {}) {
    this.cfg = {
      golden: cfg.golden,
      workDir: cfg.workDir,
      displayBase: cfg.displayBase || 100,
      startTimeoutMs: cfg.startTimeoutMs || 120e3,
      jobTimeoutMs: cfg.jobTimeoutMs || 15e3,
      env: cfg.env || process.env,
    };
    this.procs = new Map(); // slot.n → { xvfb, wm, helper }
    this.checked = null;
    this.lockHeld = false;
  }

  dir(slot) {
    return path.join(this.cfg.workDir, `slot-${slot.n}`);
  }

  mahmail(slot, ...rest) {
    return path.join(this.dir(slot), 'drive_c', 'mahmail', ...rest);
  }

  display(slot) {
    return `:${this.cfg.displayBase + slot.n}`;
  }

  env(slot) {
    return {
      ...this.cfg.env,
      WINEPREFIX: this.dir(slot),
      WINEDEBUG: '-all',
      // No Mono/Gecko install prompts, no desktop menu entries for Office.
      WINEDLLOVERRIDES: 'mscoree,mshtml=;winemenubuilder.exe=d',
      DISPLAY: this.display(slot),
    };
  }

  tool(name) {
    return which(name, this.cfg.env.PATH);
  }

  /** What the farm needs on this machine, and whether the golden prefix is there. Cached 10 s. */
  check() {
    if (this.checked && Date.now() - this.checked.at < 10e3) return this.checked.value;
    const missing = ['wine', 'wineserver', 'Xvfb', 'import', 'magick', 'pdftoppm'].filter((t) => !this.tool(t));
    const marker = path.join(this.cfg.golden, 'drive_c', 'mahmail', 'golden.ok');
    const golden = exists(marker) ? parseKv(fs.readFileSync(marker, 'utf8')) : null;
    const engines = { word: Boolean(golden && /\bword\b/.test(golden.engines || '')), outlook: Boolean(golden && /\boutlook\b/.test(golden.engines || '')) };
    const owner = this.lockOwner();
    let reason = '';
    if (missing.length) reason = `Missing on the server: ${missing.join(', ')}`;
    else if (!golden) reason = 'Office isn’t set up under Wine yet (run tools/wine-outlook/setup-golden.sh)';
    else if (!engines.outlook && !engines.word) reason = 'The Office prefix has neither Outlook nor Word';
    else if (owner) reason = `Another mahMail server (pid ${owner}) runs the farm`;
    const value = { ready: !reason, reason, engines, golden: Boolean(golden), office: golden ? golden.office || '' : '' };
    this.checked = { at: Date.now(), value };
    return value;
  }

  /** The pid of another live process holding the farm (dev server vs. service). */
  lockOwner() {
    if (this.lockHeld) return 0;
    try {
      const pid = Number(fs.readFileSync(path.join(this.cfg.workDir, 'farm.pid'), 'utf8'));
      if (pid && pid !== process.pid && exists(`/proc/${pid}`)) return pid;
    } catch {
      // no lock
    }
    return 0;
  }

  takeLock() {
    if (this.lockHeld) return;
    const owner = this.lockOwner();
    if (owner) throw new Error(`another mahMail server (pid ${owner}) runs the farm`);
    fs.mkdirSync(this.cfg.workDir, { recursive: true });
    fs.writeFileSync(path.join(this.cfg.workDir, 'farm.pid'), String(process.pid));
    this.lockHeld = true;
  }

  releaseLock() {
    if (!this.lockHeld) return;
    try {
      const file = path.join(this.cfg.workDir, 'farm.pid');
      if (Number(fs.readFileSync(file, 'utf8')) === process.pid) fs.unlinkSync(file);
    } catch {
      // gone already
    }
    this.lockHeld = false;
  }

  async killPrefix(slot) {
    if (!exists(this.dir(slot))) return;
    await run(this.tool('wineserver') || 'wineserver', ['-k'], { env: this.env(slot), timeout: 10e3 }).catch(() => undefined);
  }

  async clone(slot) {
    const dir = this.dir(slot);
    await this.killPrefix(slot);
    if (exists(dir)) await fs.promises.rm(dir, { recursive: true, force: true });
    fs.mkdirSync(this.cfg.workDir, { recursive: true });
    try {
      await run('cp', ['-a', '--reflink=always', this.cfg.golden, dir], { timeout: 30e3 });
    } catch {
      // Not Btrfs/XFS (or across volumes): a real copy.
      await fs.promises.rm(dir, { recursive: true, force: true });
      await run('cp', ['-a', this.cfg.golden, dir], { timeout: 600e3 });
    }
    await run('chmod', ['-R', 'u+w', dir], { timeout: 60e3 });
    if (slot.dpi && slot.dpi !== 96) {
      const reg = path.join(dir, 'user.reg');
      if (exists(reg)) fs.writeFileSync(reg, patchDpi(fs.readFileSync(reg, 'utf8'), slot.dpi));
    }
    for (const sub of ['in', 'out']) {
      const d = this.mahmail(slot, sub);
      await fs.promises.rm(d, { recursive: true, force: true });
      fs.mkdirSync(d, { recursive: true });
    }
    for (const f of ['ready', 'stop']) fs.rmSync(this.mahmail(slot, f), { force: true });
    // The helper comes from the repo on every start, so code updates need no new golden prefix.
    fs.copyFileSync(HELPER, this.mahmail(slot, 'helper.js'));
  }

  /** A display left behind by a crash: take it back if it's ours (an Xvfb), else refuse. */
  freeDisplay(slot) {
    const num = this.cfg.displayBase + slot.n;
    const lock = `/tmp/.X${num}-lock`;
    if (!exists(lock)) return;
    const pid = Number(fs.readFileSync(lock, 'utf8').trim());
    if (pid && aliveAs(pid, 'Xvfb')) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        throw new Error(`display :${num} belongs to another user`);
      }
    } else if (pid && exists(`/proc/${pid}`)) {
      throw new Error(`display :${num} is in use`);
    }
    fs.rmSync(lock, { force: true });
    fs.rmSync(`/tmp/.X11-unix/X${num}`, { force: true });
  }

  spawnBg(slot, cmd, args) {
    const child = spawn(cmd, args, { env: this.env(slot), stdio: 'ignore', detached: true });
    child.on('error', () => undefined);
    return child;
  }

  async start(slot) {
    this.takeLock();
    await this.clone(slot);
    this.freeDisplay(slot);
    const num = this.cfg.displayBase + slot.n;
    const procs = {};
    this.procs.set(slot.n, procs);
    procs.xvfb = this.spawnBg(slot, this.tool('Xvfb'), [`:${num}`, '-screen', '0', `${SCREEN.width}x${SCREEN.height}x24`, '-nolisten', 'tcp', '-noreset', '-dpi', String(slot.dpi || 96)]);
    for (let t = 0; !exists(`/tmp/.X11-unix/X${num}`); t += 50) {
      if (procs.xvfb.exitCode !== null || t > 8e3) throw new Error(`Xvfb :${num} didn't start`);
      await sleep(50);
    }
    // A window manager makes Office's windows size and stack predictably (optional).
    const wm = this.tool('openbox');
    if (wm) procs.wm = this.spawnBg(slot, wm, ['--sm-disable']);
    const warm = slot.warm || 'outlook';
    procs.helper = this.spawnBg(slot, this.tool('wine'), ['cscript.exe', '//nologo', '//B', 'C:\\mahmail\\helper.js', warm]);
    const ready = this.mahmail(slot, 'ready');
    for (let t = 0; !exists(ready); t += 100) {
      if (procs.helper.exitCode !== null) throw new Error('the helper quit while starting');
      if (t > this.cfg.startTimeoutMs) throw new Error(`Office didn't start in ${Math.round(this.cfg.startTimeoutMs / 1000)} s`);
      await sleep(100);
    }
    const info = parseKv(fs.readFileSync(ready, 'utf8'));
    if (info.error) throw new Error(info.error);
  }

  helperAlive(slot) {
    const p = this.procs.get(slot.n);
    return Boolean(p && p.helper && p.helper.exitCode === null);
  }

  /** Wait for a file the helper writes. */
  async waitFile(slot, file, timeoutMs) {
    for (let t = 0; !exists(file); t += 30) {
      if (!this.helperAlive(slot)) throw Object.assign(new Error('The Outlook helper stopped'), { slotBroken: true });
      if (t > timeoutMs) throw Object.assign(new Error('No answer from Office'), { slotBroken: true });
      await sleep(30);
    }
    // Written as .tmp then renamed: complete once it's there.
    return parseKv(fs.readFileSync(file, 'utf8'));
  }

  async render(slot, job) {
    const id = String(job.id).replace(/[^\w-]/g, '');
    const ext = job.mode === 'word' ? 'mht' : 'eml';
    const inDir = this.mahmail(slot, 'in');
    const outDir = this.mahmail(slot, 'out');
    const files = [path.join(inDir, `${id}.${ext}`), path.join(inDir, `${id}.ack`), path.join(outDir, `${id}.done`), path.join(outDir, `${id}.done2`), path.join(outDir, `${id}.pdf`)];
    try {
      fs.writeFileSync(files[0], job.payload);
      const spec = [`mode=${job.mode}`, `width=${job.width}`, `dpi=${slot.dpi || 96}`, `file=C:\\mahmail\\in\\${id}.${ext}`, `pdf=C:\\mahmail\\out\\${id}.pdf`, ''].join('\r\n');
      fs.writeFileSync(path.join(inDir, `${id}.tmp`), spec);
      fs.renameSync(path.join(inDir, `${id}.tmp`), path.join(inDir, `${id}.job`));

      const done = await this.waitFile(slot, files[2], this.cfg.jobTimeoutMs);
      if (done.ok !== '1') throw new Error(done.error || 'Office couldn’t open the email');
      const headers = {};
      if (done.fallback) headers['X-Outlook-Fallback'] = done.fallback;
      const scale = job.mode === 'word' ? (job.dpi || 96) / 96 : (slot.dpi || 96) / 96;
      headers['X-Outlook-Scale'] = String(Math.round(scale * 100) / 100);

      if (done.kind === 'pdf') {
        const png = await pdfToPng(files[4], Math.round(job.width * scale), Math.round(96 * scale));
        return { png, headers };
      }
      // Outlook's message body, straight off the virtual screen.
      const rect = ['x', 'y', 'w', 'h'].map((k) => Math.max(0, Math.round(Number(done[k]) || 0)));
      let png = null;
      if (rect[2] > 10 && rect[3] > 10) {
        const raw = await run(this.tool('import'), ['-silent', '-display', this.display(slot), '-window', 'root', '-crop', `${rect[2]}x${rect[3]}+${rect[0]}+${rect[1]}`, '+repage', 'png:-'], { timeout: 20e3 }).catch(() => null);
        png = raw && (await trimBottom(raw));
      }
      if (png) {
        fs.writeFileSync(files[1], 'ok');
        return { png, headers };
      }
      // Black or empty capture: have the helper print the body instead.
      fs.writeFileSync(files[1], 'pdf');
      const second = await this.waitFile(slot, files[3], this.cfg.jobTimeoutMs);
      if (second.ok !== '1') throw new Error(second.error || 'Outlook couldn’t print the email');
      headers['X-Outlook-Fallback'] = 'word-editor-pdf';
      return { png: await pdfToPng(files[4], Math.round(job.width * scale), Math.round(96 * scale)), headers };
    } finally {
      for (const f of files) fs.rmSync(f, { force: true });
    }
  }

  async stop(slot) {
    const procs = this.procs.get(slot.n) || {};
    this.procs.delete(slot.n);
    const dir = this.dir(slot);
    if (exists(dir)) {
      try {
        fs.writeFileSync(this.mahmail(slot, 'stop'), '1');
      } catch {
        // prefix half made
      }
      if (procs.helper && procs.helper.exitCode === null) {
        for (let t = 0; t < 2e3 && procs.helper.exitCode === null; t += 100) await sleep(100);
      }
      // Every Wine process of this prefix (services.exe, OUTLOOK.EXE…), not just ours.
      await this.killPrefix(slot);
    }
    for (const child of [procs.helper, procs.wm, procs.xvfb]) {
      if (child && child.exitCode === null && child.pid) {
        try {
          process.kill(-child.pid, 'SIGTERM');
        } catch {
          try {
            child.kill('SIGTERM');
          } catch {
            // gone
          }
        }
      }
    }
    await sleep(200);
    for (const child of [procs.helper, procs.wm, procs.xvfb]) {
      if (child && child.exitCode === null && child.pid) {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          // gone
        }
      }
    }
    await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => undefined);
    if (!this.procs.size) this.releaseLock();
  }

  /** Memory of every process of the slots (Wine processes found by their WINEPREFIX), MB. */
  rssMb(slots) {
    const dirs = new Set(slots.map((s) => `WINEPREFIX=${this.dir(s)}`));
    const own = new Set();
    for (const s of slots) {
      const p = this.procs.get(s.n) || {};
      for (const c of [p.xvfb, p.wm]) c && c.pid && own.add(String(c.pid));
    }
    let kb = 0;
    let pids = [];
    try {
      pids = fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d));
    } catch {
      return 0;
    }
    for (const pid of pids) {
      try {
        let mine = own.has(pid);
        if (!mine) {
          const env = fs.readFileSync(`/proc/${pid}/environ`, 'utf8');
          mine = env.split('\0').some((e) => dirs.has(e));
        }
        if (!mine) continue;
        const m = /^VmRSS:\s+(\d+)/m.exec(fs.readFileSync(`/proc/${pid}/status`, 'utf8'));
        if (m) kb += Number(m[1]);
      } catch {
        // gone, or not ours
      }
    }
    return kb / 1024;
  }
}

/** All pages of a PDF, one under the other, `width` px wide, trimmed to the content. */
async function pdfToPng(pdf, width, dpi) {
  const dir = await fs.promises.mkdtemp(path.join(path.dirname(pdf), 'pages-'));
  try {
    await run('pdftoppm', ['-png', '-r', String(dpi), '-scale-to-x', String(width), '-scale-to-y', '-1', pdf, path.join(dir, 'p')], { timeout: 30e3 });
    const pages = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.png'))
      .sort((a, b) => Number(a.replace(/\D/g, '')) - Number(b.replace(/\D/g, '')))
      .map((f) => path.join(dir, f));
    if (!pages.length) throw new Error('The PDF had no pages');
    const stacked = await run('magick', [...pages, '-append', 'png:-'], { timeout: 30e3 });
    return (await trimBottom(stacked)) || stacked;
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * The image cut below its last row of content (plus a margin), at full width.
 * `null` when the image is one flat colour (a black or empty capture).
 */
async function trimBottom(png, margin = TRIM_MARGIN) {
  const info = (await run('magick', ['png:-', '-fuzz', '2%', '-format', '%w %h %@', 'info:'], { input: png, timeout: 20e3 })).toString('utf8').trim();
  const m = /^(\d+) (\d+) (\d+)x(\d+)\+(\d+)\+(\d+)$/.exec(info);
  if (!m) return png;
  const [w, h, tw, th, , ty] = m.slice(1).map(Number);
  if (tw <= 1 || th <= 1) return null;
  const keep = Math.min(h, ty + th + margin);
  if (keep >= h) return png;
  return run('magick', ['png:-', '-crop', `${w}x${keep}+0+0`, '+repage', 'png:-'], { input: png, timeout: 20e3 });
}

module.exports = { WineDriver, patchDpi, parseKv, trimBottom, pdfToPng, which, SCREEN };
