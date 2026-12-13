/**
 * Stylesheet editor: edit `styles/*.scss|css` without leaving the app.
 * Sass checks the draft as you type (imports resolve through the project,
 * so `@use 'tokens'` works); saving updates the open .mah canvas, the Style
 * picker and the token pickers at once.
 */
import type { Editor } from 'grapesjs';
import type { MahDiagnostic } from '../../mah/ast';
import { ensureSass } from '../../mah/editor';
import { compileStylesheet, stylesheetCached } from '../../mah/styles';
import type { Session } from '../session';
import { confirm, dialog, el, toast, W } from './kit';

/** Compile `text` as `path` against the project files; resolves with errors and warnings. */
export async function checkStylesheet(files: Record<string, string>, path: string, text: string): Promise<MahDiagnostic[]> {
  const all = { ...files, [path]: text };
  const host = { readFile: (p: string) => all[p] };
  if (!stylesheetCached(path, host)) await ensureSass();
  const diagnostics: MahDiagnostic[] = [];
  compileStylesheet(path, host, diagnostics);
  return diagnostics;
}

/** First line of a Sass message, with its line number when Sass gives one. */
const short = (d: MahDiagnostic) => {
  const msg = String(d.message || '').split('\n');
  const where = msg.find((l) => /\d+:\d+/.test(l) && /scss|sass|css/.test(l));
  const line = where ? /(\d+):\d+/.exec(where)?.[1] : undefined;
  return `${line ? `Line ${line}: ` : ''}${msg[0]}`;
};

export async function openStylesheetEditor(editor: Editor, session: Session, path: string, draft?: string): Promise<void> {
  const project = session.state.project;
  if (!project) return;
  let original = '';
  try {
    original = await project.readStylesheet(path);
  } catch (err: any) {
    toast(`Couldn't open ${path}: ${err?.message || err}`, { kind: 'error' });
    return;
  }
  const files = await project.mahFiles();

  const area = el('textarea', {
    class: `${W}-input ${W}-code-input ${W}-style-code`,
    rows: '22',
    spellcheck: 'false',
    'aria-label': path,
  }) as HTMLTextAreaElement;
  area.value = draft ?? original;
  const status = el('p', { class: `${W}-hint ${W}-style-status`, role: 'status', 'aria-live': 'polite' }, 'Checking…');
  const hint = el(
    'p',
    { class: `${W}-hint` },
    'Desktop values are inlined; @media rules adjust tablet and mobile. Saving updates the canvas and the Style picker.',
  );
  const body = el('div', { class: `${W}-form` }, area, status, hint);

  let errors: MahDiagnostic[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let seq = 0;
  const check = async () => {
    const mine = ++seq;
    const diags = await checkStylesheet(files, path, area.value);
    if (mine !== seq) return;
    errors = diags.filter((d) => d.level === 'error');
    const warns = diags.filter((d) => d.level === 'warning');
    status.textContent = errors.length ? short(errors[0]) : warns.length ? `OK, ${warns.length} warning${warns.length === 1 ? '' : 's'}: ${short(warns[0])}` : 'Compiles cleanly';
    status.toggleAttribute('data-error', errors.length > 0);
  };
  area.addEventListener('input', () => {
    timer && clearTimeout(timer);
    timer = setTimeout(check, 300);
  });
  area.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      area.setRangeText('  ', area.selectionStart, area.selectionEnd, 'end');
      area.dispatchEvent(new Event('input'));
    } else if (e.key === 's' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      (area.closest(`.${W}-dialog`)?.querySelector(`.${W}-btn-primary`) as HTMLButtonElement | null)?.click();
    }
  });
  check();

  const result = await dialog({
    title: path,
    body,
    wide: true,
    buttons: [
      { label: 'Cancel', value: '' },
      { label: 'Save', value: 'save', primary: true },
    ],
    onOpen: (root) => root.classList.add(`${W}-dialog-code`),
  });
  timer && clearTimeout(timer);
  if (result !== 'save' || area.value === original) return;
  await check();
  if (errors.length && !(await confirm('Save with errors?', `${short(errors[0])}. Emails linking ${path} lose its styles until it compiles.`, 'Save anyway', true))) {
    // Keep the draft: reopen with it.
    return openStylesheetEditor(editor, session, path, area.value);
  }
  await session.saveStylesheet(path, area.value);
  toast(`Saved ${path}`);
}
