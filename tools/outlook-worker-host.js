'use strict';

/**
 * The Classic Outlook worker, run by mahMail's own server on a Windows PC
 * (tools/serve.js, `node serve.js`): starts it with Windows PowerShell when
 * a real render is first asked for (or with the server, when set), watches it, starts it again when it stops by itself, and says why it
 * doesn't run. Settings → Emulators drives it:
 *
 *   GET  /api/outlook-worker            → status() below
 *   POST /api/outlook-worker/start      start it here (stops nothing)
 *   POST /api/outlook-worker/stop       stop whatever worker has the port, also one started by hand
 *   POST /api/outlook-worker/restart    stop, then start
 *   POST /api/outlook-worker/window     stop, then start it in a window of its own (outlook-worker.cmd)
 *   POST /api/outlook-worker/options    { auto, port, wordWorkers, idleMinutes, outlook, cacheMB, maxHeightPx }
 *
 * Only for this PC's own pages (see `allowed`). The options are kept in
 * outlook-worker.json beside .env; outlook-worker.cmd (the worker alone, by
 * double-click) is written again with them.
 *
 * Node built-ins only. On other systems nothing is started and the API is 404.
 */
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');

// Not with the server: PowerShell and Word start when someone picks a real render (`wake`).
const DEFAULTS = { auto: false, port: 24818, wordWorkers: 0, idleMinutes: 10, outlook: true, cacheMB: 300, maxHeightPx: 12000 };
const RANGES = { port: [1024, 65535], wordWorkers: [0, 8], idleMinutes: [1, 240], cacheMB: [0, 4096], maxHeightPx: [1000, 60000] };
/** Ports tried when the chosen one is taken or blocked (Hyper-V, WSL and Docker reserve whole ranges). */
const TRY_PORTS = [0, 1, 2, 99, 100, 1000, 5000, 9000];
const LOG_LINES = 200;

/**
 * Word copies at once when that is left to this PC: one on a thin laptop (a
 * U or Y processor, little memory, few cores), which stays cool and quick for
 * everything else open on it; two where there is room.
 */
function autoWords(cpus = os.cpus(), bytes = os.totalmem()) {
  const thin = /\b(?:i[3579]-)?\d{3,5}(?:U|Y|G[1-7])\b|\b(?:Celeron|Pentium|Atom|N\d{2,3})\b|Snapdragon/i.test(cpus[0]?.model || '');
  return thin || cpus.length < 8 || bytes < 15 * 2 ** 30 ? 1 : 2;
}
/** It stopped by itself: started again this often, at most, in ten minutes. */
const MAX_RESTARTS = 3;

function cleanOptions(raw) {
  const out = { ...DEFAULTS };
  if (!raw || typeof raw !== 'object') return out;
  for (const key of ['auto', 'outlook']) if (typeof raw[key] === 'boolean') out[key] = raw[key];
  for (const key of Object.keys(RANGES)) {
    const n = Math.round(Number(raw[key]));
    if (raw[key] !== undefined && raw[key] !== '' && Number.isFinite(n)) out[key] = Math.max(RANGES[key][0], Math.min(RANGES[key][1], n));
  }
  return out;
}

/** The worker's own arguments: only what isn't its default. */
function workerArgs(o, port = o.port) {
  const args = [];
  if (port !== DEFAULTS.port) args.push('-Port', port);
  if (o.wordWorkers) args.push('-WordWorkers', o.wordWorkers);
  if (o.idleMinutes !== DEFAULTS.idleMinutes) args.push('-IdleMinutes', o.idleMinutes);
  if (o.cacheMB !== DEFAULTS.cacheMB) args.push('-CacheMB', o.cacheMB);
  if (o.maxHeightPx !== DEFAULTS.maxHeightPx) args.push('-MaxHeightPx', o.maxHeightPx);
  if (!o.outlook) args.push('-NoOutlook');
  return args.map(String);
}

/** Why it doesn't run, from what it printed: a code the app has advice for, and the line itself. */
function reasonOf(lines, code) {
  const text = lines.join('\n');
  const line = (re) => (lines.find((l) => re.test(l)) || '').trim();
  const known = [
    ['no-word', /Microsoft Word \(desktop Office\) is not installed/i],
    ['locked', /ConstrainedLanguage|needs FullLanguage|language mode/i],
    ['policy', /running scripts is disabled|blocked by (your )?(group policy|administrator)|software restriction|AppLocker|This program is blocked/i],
    ['antivirus', /malicious content|antivirus|virus or potentially unwanted/i],
    ['port-blocked', /Port \d+ is blocked/i],
    ['port', /Port \d+ is taken/i],
    ['compiler', /csc\.exe|Add-Type|TypeDefinition/i],
  ];
  for (const [id, re] of known) if (re.test(text)) return { id, line: line(re) };
  const last = lines.filter((l) => l.trim() && !/^\s*(\+|At line|CategoryInfo|FullyQualified)/i.test(l)).slice(-1)[0];
  return { id: 'stopped', line: (last || `It stopped (code ${code}).`).trim() };
}

/** Who has the port, from `netstat -ano -p TCP`. */
function pidOnPort(netstat, port) {
  for (const l of String(netstat).split(/\r?\n/)) {
    const m = /^\s*TCP\s+\S+:(\d+)\s+\S+:0\s+\S+\s+(\d+)\s*$/i.exec(l);
    if (m && Number(m[1]) === port) return Number(m[2]);
  }
  return 0;
}

/**
 * @param o.script  the worker (dist-app/outlook-worker/mahmail-outlook-worker.bat)
 * @param o.dir     where outlook-worker.json and .cmd live (the package's folder)
 * @param o.off     don't start it with the server (--no-worker)
 */
function createOutlookWorkerHost(o) {
  const platform = o.platform || process.platform;
  const childProcess = o.childProcess || require('child_process');
  const log = o.log || ((m) => console.log(m));
  const env = o.env || process.env;
  const wait = o.wait || ((ms) => new Promise((r) => setTimeout(r, ms)));
  const supported = platform === 'win32';
  const file = path.join(o.dir, 'outlook-worker.json');
  const launcher = path.join(o.dir, 'outlook-worker.cmd');

  let options = cleanOptions(null);
  try {
    options = cleanOptions(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    // none kept yet
  }

  /** off | starting | running (started here) | external (someone else started it) | failed */
  let state = 'off';
  let child = null;
  let port = options.port;
  let reason = null;
  let lines = [];
  let stopping = false;
  /** Stopped by hand: only a start by hand brings it back. */
  let halted = false;
  let restarts = [];
  let turn = Promise.resolve();

  const chosen = () => ({ ...options, wordWorkers: options.wordWorkers || o.words || autoWords() });
  const note = (text) => {
    lines.push(text);
    if (lines.length > LOG_LINES) lines = lines.slice(-LOG_LINES);
  };
  const say = (text) => {
    note(text);
    log(`mahMail: ${text}`);
  };

  /* ---------------- asking the worker ---------------- */
  const ask = (at, method = 'GET', pathname = '/status', ms = 2500) =>
    new Promise((resolve) => {
      const req = http.request({ host: '127.0.0.1', port: at, path: pathname, method, headers: { 'Content-Length': 0 }, timeout: ms }, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (d) => body.length < 65536 && (body += d));
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch {
            resolve({});
          }
        });
        res.on('error', () => resolve(null));
      });
      req.on('timeout', () => req.destroy());
      req.on('error', () => resolve(null));
      req.end();
    });
  const workerAt = async (at) => {
    const d = await ask(at);
    return d && d.app === 'mahmail-worker' ? d : null;
  };
  /** '' when the port is free, else the error code (EADDRINUSE, EACCES). */
  const portProblem = (at) =>
    new Promise((resolve) => {
      const s = net.createServer();
      s.once('error', (err) => resolve(err.code || 'EADDRINUSE'));
      s.listen({ port: at, host: '127.0.0.1', exclusive: true }, () => s.close(() => resolve('')));
    });

  /* ---------------- starting ---------------- */
  const powershell = () => {
    const root = env.SystemRoot || env.windir || 'C:\\Windows';
    // A 32-bit Node sees System32 as SysWOW64: Sysnative is the real one.
    const all = ['Sysnative', 'System32'].map((d) => path.join(root, d, 'WindowsPowerShell', 'v1.0', 'powershell.exe'));
    return all.find((p) => fs.existsSync(p)) || 'powershell.exe';
  };

  /** This server's environment without what breaks Windows PowerShell: the module path of a PowerShell 7 it was started from. */
  const cleanEnv = () => {
    const out = {};
    for (const key of Object.keys(env)) if (!/^PSModulePath$/i.test(key)) out[key] = env[key];
    return { ...out, MAHMAIL_WORKER_FILE: o.script, MAHMAIL_NO_PAUSE: '1' };
  };

  function writeLauncher() {
    if (!supported) return;
    const text = `@echo off\r\nrem mahMail's Classic Outlook worker alone, in its own window. Written by mahMail (Settings > Emulators).\r\ntitle mahMail Outlook worker\r\ncall "%~dp0dist-app\\outlook-worker\\mahmail-outlook-worker.bat" ${workerArgs(chosen()).join(' ')} %*\r\n`;
    try {
      if (!fs.existsSync(launcher) || fs.readFileSync(launcher, 'utf8') !== text) fs.writeFileSync(launcher, text);
    } catch {
      // a read-only folder: the built-in start still works
    }
  }

  async function choosePort() {
    for (const step of TRY_PORTS) {
      const at = options.port + step;
      if (at > 65535) continue;
      const running = await workerAt(at);
      if (running) return { at, running };
      const problem = await portProblem(at);
      if (!problem) return { at };
      say(`port ${at} is ${problem === 'EACCES' ? 'blocked by Windows' : 'taken by another program'}`);
    }
    return null;
  }

  async function begin() {
    if (!supported) return;
    if (child) return;
    reason = null;
    halted = false;
    writeLauncher();
    if (!fs.existsSync(o.script)) {
      state = 'failed';
      reason = { id: 'missing', line: `No worker at ${o.script}` };
      return say(`no Outlook worker at ${o.script}; real Outlook previews are off`);
    }
    state = 'starting';
    const place = await choosePort();
    if (!place) {
      state = 'failed';
      reason = { id: 'port', line: `No free port from ${options.port}` };
      return;
    }
    port = place.at;
    if (place.running) {
      state = 'external';
      return say(`an Outlook worker already runs at http://127.0.0.1:${port}: using it`);
    }
    // What it draws is kept by this server (tools/daemon/render.js): once is enough.
    const args = workerArgs({ ...chosen(), cacheMB: 0 }, port);
    const own = (child = childProcess.spawn(
      powershell(),
      ['-NoLogo', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-OutputFormat', 'Text', '-STA', '-Command', `& ([scriptblock]::Create([IO.File]::ReadAllText($env:MAHMAIL_WORKER_FILE))) ${args.join(' ')}`.trim()],
      // stdin: the same console as the server, so Ctrl+C reaches it and it can turn off mouse selection there.
      { stdio: ['inherit', 'pipe', 'pipe'], windowsHide: true, env: cleanEnv() },
    ));
    const mine = [];
    const read = (stream) => {
      let rest = '';
      stream?.setEncoding?.('utf8');
      stream?.on('data', (d) => {
        const parts = (rest + d).split(/\r?\n/);
        rest = parts.pop();
        parts.forEach((l) => {
          if (!l.trim()) return;
          mine.push(l);
          if (mine.length > LOG_LINES) mine.shift();
          note(l);
          log(l);
        });
      });
      stream?.on('end', () => rest.trim() && (mine.push(rest), note(rest), log(rest)));
    };
    read(own.stdout);
    read(own.stderr);
    own.on('error', (err) => {
      if (child !== own) return;
      child = null;
      state = 'failed';
      reason = { id: err.code === 'ENOENT' ? 'no-powershell' : 'policy', line: `Windows PowerShell didn’t start (${err.message})` };
      say(`the Outlook worker didn't start (${err.message}); real Outlook previews are off`);
    });
    // 'close': after the last of its output.
    own.on('close', (code) => {
      if (child !== own) return;
      child = null;
      if (stopping) return void (state = 'off');
      const ran = state === 'running';
      if (!code) return void ((state = 'off'), say('the Outlook worker stopped'));
      state = 'failed';
      reason = reasonOf(mine, code);
      say(`the Outlook worker stopped (code ${code}): ${reason.line}. The app keeps running; see Settings > Emulators.`);
      const now = Date.now();
      restarts = restarts.filter((t) => now - t < 600e3);
      if (!ran || restarts.length >= MAX_RESTARTS) return;
      restarts.push(now);
      say('starting it again');
      void queue(() => wait(2000).then(() => (child || stopping ? undefined : begin())));
    });
    // Ready once it answers (the first start compiles its helpers: a slow PC takes a while).
    void (async () => {
      for (let i = 0; i < 240 && child === own; i++) {
        if (await workerAt(port)) {
          if (child === own) state = 'running';
          return;
        }
        await wait(500);
      }
    })();
  }

  /* ---------------- stopping ---------------- */
  const run = (cmd, args) =>
    new Promise((resolve) => {
      childProcess.execFile(cmd, args, { windowsHide: true, timeout: 10000 }, (err, stdout) => resolve(err ? '' : String(stdout)));
    });

  /** The process with the port, when it is a PowerShell (a worker that hangs): ended with what it started. */
  async function endByPort(at) {
    const pid = pidOnPort(await run('netstat.exe', ['-ano', '-p', 'TCP']), at);
    if (!pid) return false;
    const who = await run('tasklist.exe', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH']);
    if (!/^"(powershell|pwsh)\.exe"/im.test(who)) {
      say(`port ${at} belongs to another program (${(/^"([^"]+)"/m.exec(who) || [])[1] || `process ${pid}`}): left alone`);
      return false;
    }
    await run('taskkill.exe', ['/PID', String(pid), '/T', '/F']);
    return true;
  }

  async function end() {
    stopping = true;
    try {
      const own = child;
      const gone = own ? new Promise((resolve) => own.once('close', resolve)) : null;
      const had = own || (await workerAt(port)) || (await portProblem(port)) === 'EADDRINUSE';
      if (had) {
        const answer = await ask(port, 'POST', '/quit', 4000);
        // It closes its Word copies on the way out (up to 25 s when one is busy).
        for (let i = 0; answer && answer.ok && i < 60; i++) {
          if (own ? child !== own : !(await portProblem(port))) break;
          await wait(500);
        }
        if (own && child === own) {
          await run('taskkill.exe', ['/PID', String(own.pid), '/T', '/F']);
          own.kill?.();
          await Promise.race([gone, wait(3000)]);
        } else if (!own && (await portProblem(port)) === 'EADDRINUSE') await endByPort(port);
        say('the Outlook worker is stopped');
      }
      child = null;
      state = 'off';
      reason = null;
    } finally {
      stopping = false;
    }
  }

  /** The same worker as a double-click on outlook-worker.cmd: Explorer starts it, with nothing of this server's. */
  async function inWindow() {
    await end();
    writeLauncher();
    state = 'starting';
    say('starting the Outlook worker in its own window');
    childProcess
      .spawn('explorer.exe', [launcher], { stdio: 'ignore', detached: true })
      .on('error', (err) => {
        state = 'failed';
        reason = { id: 'policy', line: err.message };
      })
      .unref();
    port = options.port;
    for (let i = 0; i < 120; i++) {
      await wait(500);
      if (state !== 'starting') return;
      if (await workerAt(port)) return void (state = 'external');
    }
    state = 'failed';
    reason = { id: 'window', line: 'Its window says why' };
  }

  // One at a time, in the order asked.
  function queue(job) {
    const next = turn.then(job, job);
    turn = next.catch((err) => say(`the Outlook worker: ${err.message}`));
    return next;
  }

  async function status() {
    // Started or stopped by hand meanwhile.
    if (!child && state !== 'starting') {
      const there = (await workerAt(port)) ? port : port !== options.port && (await workerAt(options.port)) ? options.port : 0;
      if (there) {
        port = there;
        state = 'external';
        reason = null;
      } else if (state === 'external') state = 'off';
    }
    return { can: true, state, port, url: `http://127.0.0.1:${port}`, reason, log: lines.slice(-60), options, defaults: DEFAULTS, file: o.script, launcher, restarts: restarts.length };
  }

  /* ---------------- the API ---------------- */
  /** This PC's own page: a localhost Host, no other Origin, and a header no other site can send. */
  function allowed(req) {
    const host = String(req.headers.host || '').toLowerCase();
    const origin = String(req.headers.origin || '').toLowerCase();
    return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) && (!origin || origin === `http://${host}` || origin === `https://${host}`) && req.headers['x-mahmail'] === 'worker';
  }
  function send(res, code, data) {
    const body = JSON.stringify(data);
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body) });
    res.end(body);
  }
  const bodyOf = (req) =>
    new Promise((resolve) => {
      let text = '';
      req.setEncoding('utf8');
      req.on('data', (d) => (text.length < 10000 ? (text += d) : req.destroy()));
      req.on('end', () => {
        try {
          resolve(JSON.parse(text || '{}'));
        } catch {
          resolve({});
        }
      });
      req.on('error', () => resolve({}));
    });

  const actions = {
    start: () => queue(begin),
    stop: () => {
      halted = true;
      if (!child && state === 'starting') state = 'off'; // waiting for its window: don't
      return queue(end);
    },
    restart: () => queue(() => end().then(begin)),
    window: () => queue(inWindow),
  };

  function handle(req, res) {
    const m = /^\/api\/outlook-worker(?:\/(start|stop|restart|window|options))?(?:\?|$)/.exec(req.url || '');
    if (!m || !supported) return false;
    if (!allowed(req)) {
      send(res, 403, { error: 'Only this PC’s own mahMail page may do that.' });
      return true;
    }
    if (!m[1]) {
      void status().then((s) => send(res, 200, s));
      return true;
    }
    if (req.method !== 'POST') {
      send(res, 405, { error: 'POST only' });
      return true;
    }
    void (async () => {
      if (m[1] === 'options') {
        options = cleanOptions({ ...options, ...(await bodyOf(req)) });
        if (!child && state !== 'external') port = options.port;
        writeLauncher();
        try {
          fs.writeFileSync(file, JSON.stringify(options, null, 2) + '\n');
        } catch (err) {
          return send(res, 500, { error: `Couldn’t save ${file} (${err.message})` });
        }
      } else {
        const done = actions[m[1]]();
        // A start answers at once (its state is polled); a stop when it is over.
        if (m[1] === 'stop') await done;
        else await Promise.race([done, wait(300)]);
      }
      send(res, 200, await status());
    })().catch((err) => send(res, 500, { error: err.message }));
    return true;
  }

  return {
    handle,
    status,
    start: () => (supported && !o.off && options.auto ? actions.start() : Promise.resolve()),
    stop: actions.stop,
    /** For the renders (tools/daemon/render.js): its port, as known now and looked for again, and how much they may take on disk. */
    port: () => port,
    /** A render was asked for and nothing answers: started now, unless someone turned it off or it can't run here. Resolves when it answers, or won't. */
    wake: async () => {
      if (!supported || o.off || halted) return;
      if (state === 'off') await queue(() => (state === 'off' ? begin() : undefined));
      for (let i = 0; i < 180 && state === 'starting'; i++) await wait(500);
    },
    look: async () => (supported ? (await status()).port : port),
    cacheMB: () => options.cacheMB,
    /** The server ends: the worker it started ends too (Ctrl+C reached it already; else it is asked). */
    shutdown: async () => {
      if (!child) return;
      const own = child;
      stopping = true;
      const gone = new Promise((resolve) => own.once('close', resolve));
      void ask(port, 'POST', '/quit', 4000);
      await Promise.race([gone, wait(25000)]);
      if (child === own) own.kill?.();
    },
  };
}

module.exports = { createOutlookWorkerHost, autoWords, cleanOptions, workerArgs, reasonOf, pidOnPort, DEFAULTS };
