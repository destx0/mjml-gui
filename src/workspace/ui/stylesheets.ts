/**
 * Stylesheet editor: opens `styles/*.scss|css` (project or shared library)
 * directly in Monaco inside the Code tab, with live Dart Sass diagnostics,
 * live canvas updates on save, and explicit override notifications for the
 * shared library style system.
 */
import type { Editor } from 'grapesjs';
import type { StylesheetDiagnostic } from '../../codeEditor/dock';
import { cmdCodeDock, ensureCodeDock, getCodeDock } from '../../codeEditor/toggleCodeDock';
import type { MahDiagnostic } from '../../mah/ast';
import { ensureSass } from '../../mah/editor';
import { compileStylesheet, stylesheetCached } from '../../mah/styles';
import type { Session } from '../session';
import { confirm, dialog, el, toast, W } from './kit';

export type StylesheetScope = 'project' | 'library';

/** Compile `text` as `path` against the project files; resolves with errors and warnings. */
export async function checkStylesheet(files: Record<string, string>, path: string, text: string): Promise<MahDiagnostic[]> {
  const all = { ...files, [path]: text };
  const host = { readFile: (p: string) => all[p] };
  if (!stylesheetCached(path, host)) await ensureSass();
  const diagnostics: MahDiagnostic[] = [];
  compileStylesheet(path, host, diagnostics);
  return diagnostics;
}

/** Extract line & column numbers from a Dart Sass diagnostic message when present. */
export function toStylesheetDiagnostic(d: MahDiagnostic): StylesheetDiagnostic {
  const msg = String(d.message || '');
  const lines = msg.split('\n');
  const loc = lines.find((l) => /\d+:\d+/.test(l) && /scss|sass|css/.test(l));
  const m = loc ? /(\d+):(\d+)/.exec(loc) : null;
  return {
    level: d.level === 'error' ? 'error' : 'warning',
    message: lines[0] || msg,
    line: m ? Number(m[1]) : d.line,
    col: m ? Number(m[2]) : d.column,
  };
}

/** First line of a Sass message, with its line number when Sass gives one. */
const short = (d: StylesheetDiagnostic | MahDiagnostic) => {
  const norm = 'col' in d && typeof d.line === 'number' ? d : toStylesheetDiagnostic(d as MahDiagnostic);
  return `${norm.line ? `Line ${norm.line}: ` : ''}${norm.message}`;
};

export interface OpenStylesheetOptions {
  scope?: StylesheetScope;
  draft?: string;
  /** Show this line (from 1), or this part of the text. */
  line?: number;
  at?: { start: number; end: number };
}

/**
 * Open a project or shared library stylesheet directly in Monaco inside the
 * Code dock. Falls back to the modal editor only if the code dock isn't wired.
 */
export async function openStylesheetEditor(
  editor: Editor,
  session: Session,
  path: string,
  optsOrDraft?: OpenStylesheetOptions | string,
): Promise<void> {
  const opts: OpenStylesheetOptions = typeof optsOrDraft === 'string' ? { draft: optsOrDraft } : optsOrDraft || {};
  const project = session.state.project;
  if (!project) return;

  const scope: StylesheetScope = opts.scope ?? (project.isLibrary ? 'library' : 'project');
  const targetProject = scope === 'library' && !project.isLibrary ? await session.library() : project;

  let original = '';
  try {
    original = await targetProject.readStylesheet(path);
  } catch (err: any) {
    toast(`Couldn't open ${path}: ${err?.message || err}`, { kind: 'error' });
    return;
  }

  let overridesLibrary = false;
  if (scope === 'project' && !project.isLibrary && session.state.workspace) {
    try {
      const lib = await session.library();
      overridesLibrary = (await lib.stylesheets()).includes(path);
    } catch {
      overridesLibrary = false;
    }
  }

  const label = path.startsWith('styles/') ? path.slice('styles/'.length) : path;
  const compilePath = scope === 'library' && !project.isLibrary ? `library/${path}` : path;

  const validate = async (text: string): Promise<StylesheetDiagnostic[]> => {
    const files = await session.mahFiles();
    const diags = await checkStylesheet(files, compilePath, text);
    return diags.map(toStylesheetDiagnostic);
  };

  const save = async (text: string, diags: StylesheetDiagnostic[]): Promise<boolean> => {
    const errors = diags.filter((d) => d.level === 'error');
    if (
      errors.length &&
      !(await confirm(
        'Save with errors?',
        `${short(errors[0])}. Emails linking ${path} lose its styles until it compiles.`,
        'Save anyway',
        true,
      ))
    ) {
      return false;
    }

    if (scope === 'library') {
      const ok = await confirm(
        'Update shared style system for all projects?',
        `Saving “${path}” in the shared library overrides the global style system across all projects that use it.`,
        'Update all projects',
        true,
      );
      if (!ok) return false;
      await session.saveLibraryStylesheet(path, text);
      toast(`Updated shared style “${label}” across all projects`, { kind: 'done' });
      return true;
    }

    await session.saveStylesheet(path, text);
    toast(
      overridesLibrary
        ? `Saved “${label}” (project override — shared library unchanged)`
        : `Saved ${path}`,
    );
    return true;
  };

  const onOverrideInProject =
    scope === 'library' && !project.isLibrary
      ? async () => {
          const own = await project.stylesheets();
          if (
            own.includes(path) &&
            !(await confirm(
              'Replace project override?',
              `This project already has ${path}. Replace it with the shared library version?`,
              'Replace',
              true,
            ))
          ) {
            return;
          }
          await project.copyStylesheetFrom(targetProject, path);
          await session.refreshLibrary();
          session.filesChanged();
          session.refreshStatus();
          toast(`Copied “${label}” into this project’s styles/ (overrides shared library locally)`, { kind: 'done' });
          await openStylesheetEditor(editor, session, path, { scope: 'project' });
        }
      : undefined;

  // Prefer Monaco inside the Code tab.
  const dock = getCodeDock(editor) ?? ensureCodeDock(editor);
  if (dock) {
    if (!editor.Commands.isActive(cmdCodeDock)) {
      editor.runCommand(cmdCodeDock);
    }
    const content = opts.draft ?? original;
    const lineStart = opts.line ? content.split('\n').slice(0, opts.line - 1).join('\n').length + (opts.line > 1 ? 1 : 0) : 0;
    dock.openStylesheet({
      path,
      scope,
      overridesLibrary,
      content,
      at: opts.at ?? (opts.line ? { start: lineStart, end: lineStart } : undefined),
      validate,
      save,
      onOverrideInProject,
    });
    return;
  }

  // Fallback modal when CodeDock isn't mounted (e.g. headless environments).
  await openStylesheetModalFallback(path, scope, opts.draft ?? original, validate, save);
}

async function openStylesheetModalFallback(
  path: string,
  scope: StylesheetScope,
  initial: string,
  validate: (text: string) => Promise<StylesheetDiagnostic[]>,
  save: (text: string, diags: StylesheetDiagnostic[]) => Promise<boolean>,
): Promise<void> {
  const area = el('textarea', {
    class: `${W}-input ${W}-code-input ${W}-style-code`,
    rows: '22',
    spellcheck: 'false',
    'aria-label': path,
  }) as HTMLTextAreaElement;
  area.value = initial;
  const status = el('p', { class: `${W}-hint ${W}-style-status`, role: 'status', 'aria-live': 'polite' }, 'Checking…');
  const hint = el(
    'p',
    { class: `${W}-hint` },
    scope === 'library'
      ? 'Shared library stylesheet: saving updates the global style system across all projects.'
      : 'Desktop values are inlined; @media rules adjust tablet and mobile. Saving updates the canvas and the Style picker.',
  );
  const body = el('div', { class: `${W}-form` }, area, status, hint);

  let diags: StylesheetDiagnostic[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let seq = 0;
  const check = async () => {
    const mine = ++seq;
    diags = await validate(area.value);
    if (mine !== seq) return;
    const errors = diags.filter((d) => d.level === 'error');
    const warns = diags.filter((d) => d.level === 'warning');
    status.textContent = errors.length
      ? short(errors[0])
      : warns.length
      ? `OK, ${warns.length} warning${warns.length === 1 ? '' : 's'}: ${short(warns[0])}`
      : 'Compiles cleanly';
    status.toggleAttribute('data-error', errors.length > 0);
  };
  area.addEventListener('input', () => {
    timer && clearTimeout(timer);
    timer = setTimeout(check, 300);
  });
  check();

  const result = await dialog({
    title: scope === 'library' ? `Library · ${path}` : path,
    body,
    wide: true,
    buttons: [
      { label: 'Cancel', value: '' },
      { label: 'Save', value: 'save', primary: true },
    ],
    onOpen: (root) => root.classList.add(`${W}-dialog-code`),
  });
  timer && clearTimeout(timer);
  if (result !== 'save' || area.value === initial) return;
  await check();
  await save(area.value, diags);
}
