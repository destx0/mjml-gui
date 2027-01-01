/**
 * Real templates kept on this computer only (`private/templates/*.vm`, never
 * in git): every tool and Format, rendered by Apache Velocity with random
 * data, must give what the template gives, tag by tag and word by word, as
 * Outlook reads it and as the others do. Skipped where there are none.
 */
import { execFileSync } from 'child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { beautifyHtml } from '../../src/codeEditor/beautify';
import { repairStrayBrackets, strayBrackets } from '../../src/codeEditor/htmlChecks';
import { outlookCommentDiagnostics } from '../../src/codeEditor/outlookComments';
import { runTools } from '../../src/htmlTools/tools';
import { lexVelocity } from '../../src/templating/velocity';

const DIR = 'private/templates';
const names = existsSync(DIR) ? readdirSync(DIR).filter((f) => f.endsWith('.vm')) : [];
const TOOL = join(__dirname, '../../tools/java-velocity');
const hasJava = (() => {
  try {
    execFileSync('java', ['-version'], { stdio: 'ignore' });
    return existsSync(join(TOOL, 'lib')) && readdirSync(join(TOOL, 'lib')).some((f) => f.startsWith('velocity-engine-core'));
  } catch {
    return false;
  }
})();

const SCENARIOS = 40;
const OFF = { mso: false, brackets: false, velocity: false, links: false, chars: false, widows: false, inline: false, unused: false, names: false, markers: false, minify: false };
type Level = 'exact' | 'tags';

const format = (s: string) => {
  const r = beautifyHtml(s);
  if (!r.ok) throw new Error(r.error);
  return r.text;
};
/** Also takes out an extra > (`</a>>`), which the others keep: measured against the source without them. */
const EVERY = 'every tool but characters';
/** How each is made, and how much must stay: Inline CSS and class names change attributes on purpose. */
const VARIANTS: Record<string, [Level, (src: string) => string]> = {
  minify: ['exact', (s) => runTools(s, { ...OFF, minify: true }).html],
  format: ['exact', format],
  'minify, then format': ['exact', (s) => format(runTools(s, { ...OFF, minify: true }).html)],
  'format, then minify': ['exact', (s) => runTools(format(s), { ...OFF, minify: true }).html],
  'unused CSS': ['tags', (s) => runTools(s, { ...OFF, unused: true }).html],
  [EVERY]: ['tags', (s) => runTools(s, { mso: true, brackets: true, velocity: true, links: true, chars: false, widows: true, inline: true, unused: true, names: true, markers: true, minify: true }).html],
};

/** Data that takes every branch now and then, from the conditions in the template. Always the same. */
function scenarios(src: string): Record<string, Record<string, unknown>> {
  let seed = 7;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const flags = new Map<string, string[]>();
  for (const [, name, value] of src.matchAll(/\$!?\{?(\w+)\.equals(?:IgnoreCase)?\(\s*["']([^"']*)["']/g)) flags.set(name, [...(flags.get(name) ?? []), value]);
  const set = new Set([...src.matchAll(/#(?:set|foreach)\s*\(\s*\$!?\{?(\w+)/g)].map((m) => m[1]));
  const all = new Set([...src.matchAll(/\$!?\{?([A-Za-z]\w*)/g)].map((m) => m[1]));
  return Object.fromEntries(
    Array.from({ length: SCENARIOS }, (_, k) => {
      const data: Record<string, unknown> = {};
      for (const name of all) {
        const values = flags.get(name);
        if (values) data[name] = k === 0 || (k > 1 && random() < 0.5) ? values[Math.floor(random() * values.length)] : 'other';
        else if (!set.has(name)) data[name] = `${name.slice(0, 5)} ${name.slice(-3)}`;
      }
      return [`s${k}`, data];
    }),
  );
}

const TOKEN = /<!--\[if[^\]]*\]>(?:<!-->)?|(?:<!--)?<!\[endif\]-->|<!--[\s\S]*?-->|<style[\s\S]*?<\/style\s*>|<!?\/?[A-Za-z](?:[^>"']|"[^"]*"|'[^']*')*>|\s+|[^<\s]+|</g;
const BLOCK = /^<!?\/?(?:doctype|html|head|body|title|meta|link|style|table|tbody|tr|td|th|div|p|h[1-6]|ul|ol|li|center|br|noscript|xml|[vow]:\w+)\b/i;
const squeeze = (t: string) => t.replace(/\s+/g, ' ').replace(/\s*(["';:=,])\s*/g, '$1').replace(/;(["'])/g, '$1').replace(/\s*(\/?>)$/, '$1');

/**
 * What a program reads: tags with their attributes, words, and a space where
 * one shows (not beside a block). `outlook`: what is in `[if mso]` counts and
 * what is in `[if !mso]` doesn't.
 */
function read(html: string, level: Level, outlook: boolean): string[] {
  const out: string[] = [];
  let hidden = false;
  let space = false;
  for (const [t] of html.matchAll(TOKEN)) {
    if (/^<!--\[if/i.test(t)) {
      hidden = /\[if\s*!mso/i.test(t) === outlook;
      out.push(`${t.replace(/\s+/g, ' ')}`);
      continue;
    }
    if (/<!\[endif\]-->$/i.test(t)) {
      hidden = false;
      out.push(t);
      continue;
    }
    if (hidden || t.startsWith('<!--')) continue;
    if (/^\s/.test(t)) {
      space = true;
      continue;
    }
    const block = BLOCK.test(t);
    if (space && !block && out.length && !BLOCK.test(out[out.length - 1])) out.push(' ');
    space = false;
    if (/^<style/i.test(t)) level === 'exact' && out.push(t.replace(/\/\*[\s\S]*?\*\/|\s+|;(?=\s*\})/g, ''));
    else if (t[0] === '<' && t.length > 1) out.push(level === 'exact' ? squeeze(t) : t.match(/^<\/?[\w:!]+/)![0]);
    else out.push(t);
  }
  return level === 'exact' ? out : out.join('\u0001').replace(/&nbsp;|\u0001 \u0001/g, ' ').split('\u0001');
}

const code = (s: string) =>
  lexVelocity(s)
    .filter((t) => t.kind !== 'text')
    .map((t) => s.slice(t.start, t.end).replace(/"[^"]*"|\s+/g, (m) => (m[0] === '"' ? m : '')));

/** The first place two lists part, with what is around it: a list of 10,000 says nothing. */
const parts = (a: string[], b: string[]) => {
  const i = a.findIndex((x, k) => x !== b[k]);
  if (i < 0 && a.length === b.length) return null;
  const at = i < 0 ? a.length : i;
  return { was: a.slice(Math.max(0, at - 3), at + 4).join(' ⏐ '), now: b.slice(Math.max(0, at - 3), at + 4).join(' ⏐ ') };
};

(names.length ? describe : describe.skip)('private templates', () => {
  test.each(names)('%s: code and Outlook comments', (name) => {
    const src = readFileSync(join(DIR, name), 'utf8');
    const marks = (s: string) => s.match(/<!--\[if[^\]]*\]>(<!-->)?|(<!--)?<!\[endif\]-->/g) ?? [];
    for (const [label, [, make]] of Object.entries(VARIANTS)) {
      const out = make(src);
      expect([label, parts(code(src), code(out))]).toEqual([label, null]);
      expect([label, parts(marks(src), marks(out))]).toEqual([label, null]);
      expect([label, outlookCommentDiagnostics(out)]).toEqual([label, []]);
    }
    const { text, count } = repairStrayBrackets(src);
    expect(src.length - text.length).toBe(count);
    expect(strayBrackets(text)).toEqual([]);
    expect(strayBrackets(VARIANTS[EVERY][1](src))).toEqual([]);
    const once = format(src);
    expect(parts(once.split('\n'), format(once).split('\n'))).toBeNull();
  }, 60000);

  (hasJava ? test : test.skip).each(names)('%s: renders the same in Java', (name) => {
    const src = readFileSync(join(DIR, name), 'utf8');
    const made = [src, repairStrayBrackets(src).text, ...Object.values(VARIANTS).map(([, make]) => make(src))];
    const dir = mkdtempSync(join(tmpdir(), 'mah-private-'));
    try {
      const data = scenarios(src);
      // All in one: starting Java is what takes long.
      writeFileSync(join(dir, 'email.vm'), made.join('\n@@@NEXT@@@\n'));
      writeFileSync(join(dir, 'data.json'), JSON.stringify(data));
      execFileSync('java', ['-cp', join(TOOL, 'lib/*'), join(TOOL, 'Render.java'), join(dir, 'email.vm'), join(dir, 'data.json'), dir], { stdio: 'pipe' });
      const seen = new Set<string>();
      for (let i = 0; i < SCENARIOS; i++) {
        const [was, repaired, ...now] = readFileSync(join(dir, `${i}.html`), 'utf8').split('@@@NEXT@@@');
        seen.add(was);
        const want = new Map<string, string[]>();
        Object.entries(VARIANTS).forEach(([label, [level]], v) => {
          for (const outlook of [true, false]) {
            const key = `${label === EVERY} ${level} ${outlook}`;
            if (!want.has(key)) want.set(key, read(label === EVERY ? repaired : was, level, outlook));
            expect([label, i, outlook, parts(want.get(key)!, read(now[v], level, outlook))]).toEqual([label, i, outlook, null]);
          }
        });
      }
      expect(seen.size).toBeGreaterThan(SCENARIOS / 2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60000);
});
