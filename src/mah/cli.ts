/**
 * Headless CLI for .mah projects and CI builds:
 *
 *   mah build <project|file.mah> [--out <dir>] [--ext .vm|.html] [--stdout]
 *   mah check <project|file.mah>        (format + compile check, exits 1 on failure)
 *   mah format <project|file.mah> [--write]
 *   mah outlook-render …   (tools/outlook-render-cli.js, async, run by tools/mah-cli.js)
 */
import * as fs from 'fs';
import * as path from 'path';
import { darkMetaTags, parseDarkCss } from '../darkMode';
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
    else if (a === '--help' || a === '-h') flags.help = true;
    else positional.push(a);
  }
  return { positional, flags };
}

const HELP = `Usage:
  mah build <project|file.mah> [--out <dir>] [--ext .vm|.html] [--stdout] [--root <dir>]
  mah check <project|file.mah> [--root <dir>]
  mah format <project|file.mah> [--write] [--root <dir>]
  mah outlook-render <project|file.mah|file.html>... [--out <dir>] [--mode word|outlook] [--worker <url>]
      (real Classic Outlook renders from the Windows worker, http://127.0.0.1:24818)`;

/** Run the headless CLI. Returns exit code (0 = ok, 1 = error). */
export function runMahCli(argv: string[], io: CliIo = defaultIo): number {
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
    let failed = 0;
    for (const rel of allMah) {
      const src = host.readFile(rel) || '';
      if (formatMah(src) !== src) {
        io.err(`format error: ${rel} is not canonically formatted`);
        failed++;
      }
    }
    for (const rel of emails) {
      const res = compileMah(rel, host);
      const errs = res.diagnostics.filter((d) => d.level === 'error');
      const warns = res.diagnostics.filter((d) => d.level === 'warning');
      warns.forEach((w) => io.err(`warn ${w.file || rel}${w.line ? `:${w.line}` : ''}: ${w.message}`));
      errs.forEach((e) => io.err(`error ${e.file || rel}${e.line ? `:${e.line}` : ''}: ${e.message}`));
      if (errs.length) failed++;
      else io.out(`ok ${rel} (${(res.stats.bytes / 1024).toFixed(1)} KB, ${res.stats.tables} tables)`);
    }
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
