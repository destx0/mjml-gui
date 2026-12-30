/**
 * The .vm export rendered by Apache Velocity (Java), the production
 * pipeline, for every demo scenario, and compared with velocityjs (what the
 * editor previews). Needs a JDK and `tools/java-velocity/fetch.sh`; skipped
 * otherwise.
 */
import { execFileSync } from 'child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import * as sass from 'sass';
import { compileMah, registerSass } from '../../src/mah';
import { velocity } from '../../src/templating/velocity';
import { DEMO_DATA } from '../../src/mah/editor/demoData';
import { productionHtml } from '../../src/production';
import { appPreferences } from '../../src/settings/preferences';
import { runTools } from '../../src/htmlTools/tools';
import { DEFAULT_TOOLS } from '../../src/htmlTools/toolsInfo';
import { DATA, MAILS } from '../velocityMails';

registerSass(sass);

const TOOL = join(__dirname, '../../tools/java-velocity');
const hasJava = (() => {
  try {
    execFileSync('java', ['-version'], { stdio: 'ignore' });
    return existsSync(join(TOOL, 'lib')) && readdirSync(join(TOOL, 'lib')).some((f) => f.startsWith('velocity-engine-core'));
  } catch {
    return false;
  }
})();

const ROOT = 'examples/nest-retirement';
const files: Record<string, string> = {};
['emails', 'components', 'styles'].forEach((dir) =>
  readdirSync(`${ROOT}/${dir}`).forEach((f) => {
    files[`${dir}/${f}`] = readFileSync(`${ROOT}/${dir}/${f}`, 'utf8');
  }),
);

/** Whitespace differs between engines (Java gobbles directive lines): compare the rest. */
const norm = (html: string) => html.replace(/\s+/g, ' ').replace(/> </g, '><').trim();

(hasJava ? describe : describe.skip)('.vm in Java Velocity', () => {
  test.each([
    ['as compiled', (html: string) => html],
    ['as exported (unused CSS removed, minified)', (html: string) => productionHtml(html, { mode: 'minified' })],
    [
      'with redundant tables and styles removed',
      (html: string) => {
        appPreferences.set({ exportOptimize: true });
        const out = productionHtml(html, { mode: 'minified' });
        appPreferences.set({ exportOptimize: false });
        return out;
      },
    ],
  ])('every scenario renders the same in Java as in the editor preview: %s', (_label, finish) => {
    const compiled = compileMah('emails/Retirement.mah', { readFile: (p) => files[p] });
    expect(compiled.diagnostics.filter((d) => d.level === 'error')).toEqual([]);
    const res = { html: finish(compiled.html) };
    const dir = mkdtempSync(join(tmpdir(), 'mah-java-'));
    const scenarios = JSON.parse(DEMO_DATA).$scenarios;
    writeFileSync(join(dir, 'email.vm'), res.html);
    writeFileSync(join(dir, 'data.json'), JSON.stringify(scenarios));
    execFileSync('java', ['-cp', join(TOOL, 'lib/*'), join(TOOL, 'Render.java'), join(dir, 'email.vm'), join(dir, 'data.json'), dir], { stdio: 'pipe' });
    Object.keys(scenarios).forEach((name, i) => {
      const java = readFileSync(join(dir, `${i}.html`), 'utf8');
      expect(java).not.toMatch(/^\s*#(if|elseif|else|end|foreach|set)\b/m);
      expect(java).not.toMatch(/\$\{?[A-Za-z]/);
      expect([name, norm(java)]).toEqual([name, norm(String(velocity.render(res.html, scenarios[name])))]);
    });
    rmSync(dir, { recursive: true, force: true });
  }, 60000);

  test('Studio’s tools change nothing Java shows', () => {
    const names = Object.keys(MAILS);
    // One template for all of them: starting Java is what takes long.
    const render = (finish: (html: string) => string) => {
      const dir = mkdtempSync(join(tmpdir(), 'mah-java-'));
      writeFileSync(join(dir, 'email.vm'), names.map((n) => finish(MAILS[n])).join('\n@@@\n'));
      writeFileSync(join(dir, 'data.json'), JSON.stringify(Object.fromEntries(DATA.map((d, i) => [`d${i}`, d]))));
      execFileSync('java', ['-cp', join(TOOL, 'lib/*'), join(TOOL, 'Render.java'), join(dir, 'email.vm'), join(dir, 'data.json'), dir], { stdio: 'pipe' });
      const out = DATA.flatMap((_, i) => {
        const mails = readFileSync(join(dir, `${i}.html`), 'utf8').split('@@@');
        expect(mails).toHaveLength(names.length);
        return mails.map((html, k) => {
          const words = html.replace(/<style[\s\S]*?<\/style>|<!--(?!\[if|<!)[\s\S]*?-->/g, '').replace(/<!--\[if mso\]>\s*<!\[endif\]-->/g, '').replace(/&nbsp;/g, ' ');
          return `${names[k]} ${i}: ${words.replace(/\s*(<[^>]*>\s*)+/g, '|').replace(/\s+/g, ' ')}`;
        });
      });
      rmSync(dir, { recursive: true, force: true });
      return out;
    };
    const off = { mso: false, brackets: false, velocity: false, chars: false, widows: false, inline: false, unused: false, names: false, markers: false, minify: false };
    const want = render((html) => html);
    expect(render((html) => runTools(html, { ...off, minify: true }).html)).toEqual(want);
    expect(render((html) => runTools(html, { ...DEFAULT_TOOLS, chars: false }).html)).toEqual(want);
    expect(render((html) => runTools(html, { ...DEFAULT_TOOLS, chars: false, inline: true, names: true, markers: true }).html)).toEqual(want);
  }, 60000);
});
