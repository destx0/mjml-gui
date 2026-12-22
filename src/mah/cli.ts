/**
 * Headless CLI for .mah projects and CI builds:
 *
 *   mah build <project|file.mah> [--out <dir>] [--ext .vm|.html] [--stdout]
 *   mah check <project|file.mah> [--strict] [--json] [--urls]   (every check of the app; exits 1 on errors)
 *   mah format <project|file.mah> [--write]
 *   mah outlook-render …   (tools/outlook-render-cli.js, async, run by tools/mah-cli.js)
 */
import * as fs from 'fs';
import * as path from 'path';
import { darkMetaTags, parseDarkCss } from '../darkMode';
import { Finding, checkComponent, checkEmail, checkStylesheet, projectLint } from '../compat/check';
import { EmailUrl, UrlResult, emailUrls, urlFindings } from '../compat/urlCheck';
import { compileMah } from './compile';
import { formatMah } from './format';
import { MahHost } from './include';

export interface CliIo {
  out(line: string): void;
  err(line: string): void;
}

const defaultIo: CliIo = {
  out: (s) => process.stdout.write(`${s}\n`),
  err: (s) => process.stderr.write(`${s}\n`),
};

/** Build a POSIX-path `MahHost` rooted at `rootDir`. */
export function fsHost(rootDir: string): MahHost {
  const root = path.resolve(rootDir);
  return {
    readFile(rel: string) {
      const full = path.resolve(root, rel.replace(/^\/+/, ''));
      if (full !== root && !full.startsWith(root + path.sep)) return undefined;
      return fs.existsSync(full) && fs.statSync(full).isFile() ? fs.readFileSync(full, 'utf8') : undefined;
    },
  };
}

/** Find project root and target email/component relative paths from a CLI target. */
function resolveTarget(target: string, explicitRoot?: string): { root: string; emails: string[]; allMah: string[] } {
  const abs = path.resolve(target);
  if (!fs.existsSync(abs)) throw new Error(`Path not found: ${target}`);

  if (fs.statSync(abs).isFile()) {
    const dir = path.dirname(abs);
    const root = explicitRoot
      ? path.resolve(explicitRoot)
      : path.basename(dir) === 'emails' || path.basename(dir) === 'components'
        ? path.dirname(dir)
        : dir;
    const rel = path.relative(root, abs).split(path.sep).join('/');
    return { root, emails: [rel], allMah: [rel] };
  }

  const root = explicitRoot ? path.resolve(explicitRoot) : abs;
  const listDir = (sub: string) => {
    const d = path.join(root, sub);
    if (!fs.existsSync(d) || !fs.statSync(d).isDirectory()) return [];
    return fs
      .readdirSync(d)
      .filter((f) => f.endsWith('.mah'))
      .sort()
      .map((f) => `${sub}/${f}`);
  };
  const emails = listDir('emails');
  const components = listDir('components');
  if (!emails.length && !components.length) {
    // Flat directory of .mah files.
    const flat = fs
      .readdirSync(root)
      .filter((f) => f.endsWith('.mah'))
      .sort();
    return { root, emails: flat, allMah: flat };
  }
  return { root, emails, allMah: [...emails, ...components] };
}

function parseFlags(args: string[]) {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--out' || a === '-o') flags.out = args[++i] || '';
    else if (a === '--ext') flags.ext = args[++i] || '.vm';
    else if (a === '--root') flags.root = args[++i] || '';
    else if (a === '--write' || a === '-w') flags.write = true;
    else if (a === '--stdout') flags.stdout = true;
    else if (a === '--strict' || a === '--json' || a === '--quiet' || a === '--urls') flags[a.slice(2)] = true;
    else if (a === '--only') flags.only = args[++i] || '';
    else if (a === '--help' || a === '-h') flags.help = true;
    else positional.push(a);
  }
  return { positional, flags };
}

const HELP = `Usage:
  mah build <project|file.mah> [--out <dir>] [--ext .vm|.html] [--stdout] [--root <dir>]
  mah check <project|file.mah> [--strict] [--quiet] [--json] [--urls] [--only rule,rule] [--root <dir>]
      (format, compile, links, accessibility, Compatibility, size and the project's own rules;
       exits 1 on errors, with --strict on warnings too;
       --urls opens every link and image too, needs internet)
  mah format <project|file.mah> [--write] [--root <dir>]
  mah outlook-render <project|file.mah|file.html>... [--out <dir>] [--mode word|outlook] [--worker <url>]
      (real Classic Outlook renders from the Windows worker, http://127.0.0.1:24818)`;

/**
 * `mah check --urls`: open the links and images of the target's emails
 * (`check` is tools/url-check-api.js). Dead ones come back as findings, on
 * the line of the source that has the address.
 */
export async function checkCliUrls(argv: string[], check: (urls: EmailUrl[]) => Promise<UrlResult[]>): Promise<Finding[]> {
  const { positional, flags } = parseFlags(argv);
  if (positional[0] !== 'check' || !positional[1] || !flags.urls) return [];
  let target: ReturnType<typeof resolveTarget>;
  try {
    target = resolveTarget(positional[1], typeof flags.root === 'string' ? flags.root : undefined);
  } catch {
    return []; // runMahCli says why
  }
  const host = fsHost(target.root);
  const out: Finding[] = [];
  for (const rel of target.emails) {
    const { urls } = emailUrls(compileMah(rel, host).html);
    if (!urls.length) continue;
    const results = await check(urls);
    if (results.every((r) => r.offline)) return [{ level: 'warning', file: rel, rule: 'dead-url', message: 'No internet: links and images were not opened' }];
    const src = host.readFile(rel) || '';
    urlFindings(urls, results).forEach((f) => {
      const spellings = [f.url, f.url.replace(/&/g, '&amp;')];
      const at = [...(f.kind === 'image' ? spellings.map((u) => `src="${u}`) : []), ...spellings].map((u) => src.indexOf(u)).find((i) => i >= 0);
      out.push({ level: f.level === 'warn' ? 'warning' : f.level, file: rel, rule: 'dead-url', message: f.text, ...(at === undefined ? {} : { line: src.slice(0, at).split('\n').length }) });
    });
  }
  return out;
}

/** Run the headless CLI (`extra`: findings `mah check` adds to its own). Returns exit code (0 = ok, 1 = error). */
export function runMahCli(argv: string[], io: CliIo = defaultIo, extra: Finding[] = []): number {
  const { positional, flags } = parseFlags(argv);
  const cmd = positional[0];
  const target = positional[1];

  if (flags.help || !cmd || cmd === 'help') {
    io.out(HELP);
    return 0;
  }
  if (!target) {
    io.err(`Missing target path.\n${HELP}`);
    return 1;
  }

  let resolved: ReturnType<typeof resolveTarget>;
  try {
    resolved = resolveTarget(target, typeof flags.root === 'string' ? flags.root : undefined);
  } catch (err: any) {
    io.err(String(err?.message || err));
    return 1;
  }

  const { root, emails, allMah } = resolved;
  const host = fsHost(root);

  if (cmd === 'format') {
    let dirty = 0;
    for (const rel of allMah) {
      const abs = path.join(root, rel);
      const src = fs.readFileSync(abs, 'utf8');
      const formatted = formatMah(src);
      if (formatted !== src) {
        dirty++;
        if (flags.write) {
          fs.writeFileSync(abs, formatted, 'utf8');
          io.out(`formatted ${rel}`);
        } else {
          io.err(`not canonical: ${rel}`);
        }
      }
    }
    if (!flags.write && dirty) {
      io.err(`${dirty} file(s) need formatting (run with --write).`);
      return 1;
    }
    if (!dirty) io.out(`ok (${allMah.length} file${allMah.length === 1 ? '' : 's'})`);
    return 0;
  }

  if (cmd === 'check') {
    const lint = projectLint(host);
    const only = typeof flags.only === 'string' ? flags.only.split(',').map((r) => r.trim()) : null;
    const all: Finding[] = [];
    const summary: string[] = [];
    for (const rel of allMah) {
      const src = host.readFile(rel) || '';
      if (formatMah(src) !== src) all.push({ level: 'error', file: rel, rule: 'format', message: 'not canonically formatted (mah format --write)' });
      if (!emails.includes(rel)) all.push(...checkComponent(rel, src, lint));
    }
    for (const rel of emails) {
      const res = checkEmail(rel, host.readFile(rel) || '', host, lint);
      all.push(...res.findings);
      const failed = res.findings.some((f) => f.level === 'error');
      failed || summary.push(`ok ${rel} (${(res.bytes / 1024).toFixed(1)} KB, ${res.tables} tables)`);
    }
    // A project's stylesheets: Compatibility reads them too.
    if (allMah.length > 1 || fs.statSync(path.resolve(target)).isDirectory()) {
      const dir = path.join(root, 'styles');
      if (fs.existsSync(dir))
        fs.readdirSync(dir)
          .filter((f) => /\.(s[ac]ss|css)$/i.test(f))
          .sort()
          .forEach((f) => all.push(...checkStylesheet(`styles/${f}`, host.readFile(`styles/${f}`) || '', lint)));
    }
    all.push(...extra);
    const shown = all.filter((f) => (!only || only.includes(f.rule)) && !(flags.quiet && f.level !== 'error'));
    const count = (level: Finding['level']) => shown.filter((f) => f.level === level).length;
    const failed = count('error') > 0 || (!!flags.strict && count('warning') > 0);
    if (flags.json) {
      io.out(JSON.stringify({ ok: !failed, errors: count('error'), warnings: count('warning'), notes: count('info'), findings: shown }, null, 2));
      return failed ? 1 : 0;
    }
    const label = { error: 'error', warning: 'warn', info: 'note' };
    shown.forEach((f) => io.err(`${label[f.level]} ${f.file}${f.line ? `:${f.line}${f.column ? `:${f.column}` : ''}` : ''}: ${f.message} [${f.rule}]`));
    summary.forEach((line) => io.out(line));
    if (shown.length) io.err(`${count('error')} errors, ${count('warning')} warnings, ${count('info')} notes`);
    return failed ? 1 : 0;
  }

  if (cmd === 'build') {
    if (!emails.length) {
      io.err('No .mah emails found to build.');
      return 1;
    }
    const ext = typeof flags.ext === 'string' && flags.ext ? (flags.ext.startsWith('.') ? flags.ext : `.${flags.ext}`) : '.vm';
    const outDir = typeof flags.out === 'string' && flags.out ? path.resolve(flags.out) : path.join(root, 'out');
    let failed = 0;

    for (const rel of emails) {
      const src = host.readFile(rel) || '';
      const res = compileMah(rel, host);
      const html = darkMetaTags(res.html, parseDarkCss(src));
      const errs = res.diagnostics.filter((d) => d.level === 'error');
      const warns = res.diagnostics.filter((d) => d.level === 'warning');
      warns.forEach((w) => io.err(`warn ${w.file || rel}${w.line ? `:${w.line}` : ''}: ${w.message}`));
      errs.forEach((e) => io.err(`error ${e.file || rel}${e.line ? `:${e.line}` : ''}: ${e.message}`));
      if (errs.length) {
        failed++;
        continue;
      }
      if (flags.stdout) {
        io.out(html);
      } else {
        fs.mkdirSync(outDir, { recursive: true });
        const base = path.basename(rel, '.mah');
        const dest = path.join(outDir, `${base}${ext}`);
        fs.writeFileSync(dest, html, 'utf8');
        io.out(`built ${rel} → ${path.relative(process.cwd(), dest)} (${(res.stats.bytes / 1024).toFixed(1)} KB, ${res.stats.tables} tables)`);
      }
    }
    return failed ? 1 : 0;
  }

  io.err(`Unknown command "${cmd}".\n${HELP}`);
  return 1;
}
