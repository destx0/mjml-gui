/** Studio's tools and Format never change what a Velocity template does: its code, its lines and what it renders. */
import { beautifyHtml } from '../../src/codeEditor/beautify';
import { runTools } from '../../src/htmlTools/tools';
import { DEFAULT_CHARS, type ToolState } from '../../src/htmlTools/toolsInfo';
import { lexVelocity, velocity } from '../../src/templating/velocity';
import { DATA, MAILS } from '../velocityMails';

const IDS = ['chars', 'widows', 'inline', 'unused', 'names', 'markers', 'minify', 'velocity', 'mso', 'brackets'] as const;
const toolsOf = (bits: number) => Object.fromEntries(IDS.map((id, i) => [id, !!((bits >> i) & 1)])) as ToolState;

/** Every bit of template code as written (Windows line ends aside). */
const code = (s: string) => lexVelocity(s).filter((t) => t.kind !== 'text').map((t) => s.slice(t.start, t.end).replace(/\r\n/g, '\n').trimEnd());
/** Which directives and comments start a line, and which end one (in a tag, any space will do). */
const lines = (s: string) => {
  const inTag = (i: number) => /<[a-z][^<>]*$/i.test(s.slice(0, i).replace(/#(?:else)?if\([^\n]*?\)/g, ''));
  return lexVelocity(s)
    .filter((t) => t.kind === 'directive' || t.kind === 'comment')
    .map((t) => {
      const text = s.slice(t.start, t.end);
      return {
        text: text.trim(),
        starts: !inTag(t.start) && /(^|\n)[ \t]*$/.test(s.slice(0, t.start)),
        ends: !inTag(t.start) && (/\n\s*$/.test(text) || /^[ \t]*(\r?\n|$)/.test(s.slice(t.end))),
      };
    });
};
/** The code that had its line to itself and shares it now. */
const joined = (was: ReturnType<typeof lines>, now: ReturnType<typeof lines>) => was.filter((l, i) => (l.starts && !now[i]?.starts) || (l.ends && !now[i]?.ends)).map((l) => l.text);
const shown = (s: string, data: object) =>
  String(velocity.render(s, structuredClone(data) as Record<string, unknown>))
    .replace(/<style[\s\S]*?<\/style>|<!--(?!\[if|<!)[\s\S]*?-->/g, '')
    .replace(/<!--\[if[\s\S]*?<!\[endif\]-->/g, (m) => m.replace(/\s+/g, ''))
    .replace(/\s*(<[^>]*>)\s*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

describe('Velocity comes through Studio’s tools whole', () => {
  test.each(Object.keys(MAILS))('%s', (name) => {
    const src = MAILS[name];
    const want = { code: code(src), lines: lines(src) };
    for (let bits = 0; bits < 256; bits++) {
      const out = runTools(src, { ...toolsOf(bits), brackets: true, links: true }).html;
      const on = IDS.filter((_, i) => (bits >> i) & 1).join(' ');
      expect({ on, code: code(out) }).toEqual({ on, code: want.code });
      expect([on, joined(want.lines, lines(out))]).toEqual([on, []]);
      // These two change what is rendered by themselves: classes and styles, not words.
      const words = (s: string) => s.replace(/(<[^>]*>)+/g, '|').replace(/&nbsp;|\s+/g, ' ');
      if (!(bits & 1)) DATA.forEach((d, i) => expect([on, i, words(shown(out, d))]).toEqual([on, i, words(shown(src, d))]));
    }
  }, 30000);

  test.each(Object.keys(MAILS))('Fix characters’ settings: %s', (name) => {
    const src = MAILS[name];
    const all = Object.fromEntries(Object.keys(DEFAULT_CHARS).map((k) => [k, true])) as unknown as typeof DEFAULT_CHARS;
    for (const chars of [all, { ...all, removeLineBreaks: false }]) {
      const out = runTools(src, toolsOf(127), chars).html;
      expect(code(out)).toEqual(code(src));
      expect(joined(lines(src), lines(out))).toEqual([]);
    }
  });

  test.each(Object.keys(MAILS))('Format: %s', (name) => {
    const src = MAILS[name];
    const r = beautifyHtml(src);
    if (!r.ok) return;
    const flat = (l: string[]) => l.map((c) => c.replace(/\s+/g, ' ').replace(/\( | (?=\)$)/g, (m) => m.trim()));
    expect(flat(code(r.text))).toEqual(flat(code(src)));
    DATA.forEach((d) => expect(shown(r.text, d).replace(/\s/g, '')).toEqual(shown(src, d).replace(/\s/g, '')));
  });
});
