/**
 * The Problems panel of the docks: what is wrong in the open file and what its
 * email uses that inboxes lack, with the code open or not. Found while it is on
 * screen only. A row leads to the code, or to the inboxes that fail.
 */
import type { Editor } from 'grapesjs';
import { loadCompat } from '../compat/data';
import { groupIssues } from '../compat/diagnose';
import { emailIssues } from '../compat/emailIssues';
import { compatSettings } from '../compat/settings';
import { cmdCompatGuide } from '../core/contracts';
import { getMahState, evMahState } from '../mah/editor/state';
import type { Shell } from '../ui/shellRef';
import type { ValidationError } from './diagnostics';
import { ensureProblemStyles } from './problemsList';

const WAIT_MS = 500;
const P = 'mjml-probs';

interface Row {
  level: 'error' | 'warning' | 'info';
  text: string;
  meta: string;
  run: () => void;
}

export interface ProblemsPanelDeps {
  source: () => string;
  validate: (src: string) => Promise<ValidationError[]>;
  /** Shows a place of the open file in the code. */
  reveal: (path: string, start: number, end: number) => void;
}

/** From an error's own offsets, else its whole line. */
function rangeOf(src: string, e: ValidationError): [number, number] {
  if (e.start !== undefined) return [e.start, e.end ?? e.start];
  const lines = src.split('\n');
  const at = Math.max(0, Math.min((e.line ?? 1) - 1, lines.length - 1));
  const start = lines.slice(0, at).reduce((n, l) => n + l.length + 1, 0);
  return [start, start + lines[at].length];
}

export function mountProblemsPanel(editor: Editor, shell: Shell, deps: ProblemsPanelDeps): () => void {
  ensureProblemStyles();
  const host = shell.problemsHost;
  let shown = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let run = 0;

  const say = (text: string) => {
    const el = document.createElement('div');
    el.className = 'mj-problems-empty';
    el.textContent = text;
    host.replaceChildren(el);
  };

  const find = async (): Promise<Row[]> => {
    const path = getMahState(editor)!.path;
    const src = deps.source();
    const found = (await deps.validate(src)).map((e): Row => ({
      level: e.level ?? 'error',
      text: e.message || e.formattedMessage || '',
      meta: [e.line ? `Line ${e.line}` : '', e.source || '.mah', e.code].filter(Boolean).join(' · '),
      run: () => deps.reveal(path, ...rangeOf(src, e)),
    }));
    if (compatSettings().level === 'off') return found;
    await loadCompat().catch(() => undefined);
    const groups = groupIssues(emailIssues(editor).filter((i) => i.severity !== 'hint'));
    return found.concat(
      groups.map((g): Row => ({
        level: g.severity === 'error' ? 'error' : 'warning',
        text: g.hits[0].message,
        meta: ['Compatibility', g.feature.title, g.hits.length > 1 ? `${g.hits.length} places` : ''].filter(Boolean).join(' · '),
        run: () => void editor.runCommand(cmdCompatGuide, { slug: g.feature.slug }),
      })),
    );
  };

  const paint = async () => {
    const mine = ++run;
    if (!getMahState(editor)) return say('Open an email to see its problems.');
    let rows: Row[];
    try {
      rows = await find();
    } catch {
      if (mine === run) say('Couldn’t check this email.');
      return;
    }
    if (mine !== run || !shown) return;
    if (!rows.length) return say('No problems in this email.');
    const rank = { error: 0, warning: 1, info: 2 };
    rows.sort((a, b) => rank[a.level] - rank[b.level]);
    host.replaceChildren(
      ...rows.map((r) => {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = `${P}-row ${P}-row--${r.level}`;
        const text = document.createElement('span');
        text.className = `${P}-msg`;
        text.textContent = r.text;
        const meta = document.createElement('span');
        meta.className = `${P}-meta`;
        meta.textContent = r.meta;
        text.append(meta);
        row.append(text);
        row.addEventListener('click', r.run);
        return row;
      }),
    );
  };
  const later = () => {
    if (!shown) return;
    clearTimeout(timer);
    timer = setTimeout(() => void paint(), WAIT_MS);
  };

  const events = `update ${evMahState}`;
  editor.on(events, later);
  shell.registerPanel({
    id: 'problems',
    label: 'Problems',
    icon: 'alert',
    el: host,
    home: 'bottom',
    order: 1,
    onShow: () => {
      shown = true;
      void paint();
    },
    onHide: () => (shown = false),
  });
  if (shell.isPanelVisible('problems')) {
    shown = true;
    void paint();
  }
  return () => {
    shown = false;
    clearTimeout(timer);
    editor.off(events, later);
  };
}
