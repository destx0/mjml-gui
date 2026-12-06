/**
 * Right panel: Design | History. History lists saved versions of the project
 * (newest first) with the changes since the last one, and lets you preview,
 * compare and restore a version.
 */
import type { Editor } from 'grapesjs';
import { defineMjmlTheme, registerMjmlLanguage } from '../../codeEditor/mjmlLanguage';
import { loadMonaco } from '../../codeEditor/monacoLoader';
import { LibraryComponent, expandComponents, injectPresets, parseComponentFile, parsePresetsFile, resolveAssets } from '../../library/context';
import { Version } from '../git';
import { OpenFile, Session, evState } from '../session';
import { COMPONENTS, PRESETS_FILE } from '../workspace';
import { ago, confirm, el, icon, toast, W } from './kit';

const HISTORY_TAB_KEY = 'mjws-right-tab';

/** Compile a file as it was in a version, with that version's components and presets. */
async function compileAt(editor: Editor, session: Session, oid: string | null, path: string) {
  const project = session.state.project!;
  const repo = project.repo;
  let src: string | null;
  let components: Record<string, LibraryComponent> = {};
  let presets = '';
  if (oid) {
    src = await repo.readAt(oid, path);
    const files = await repo.filesAt(oid);
    for (const f of files.filter((f) => f.startsWith(`${COMPONENTS}/`) && f.endsWith('.mjml'))) {
      const name = f.slice(COMPONENTS.length + 1, -5);
      components[name] = parseComponentFile(name, (await repo.readAt(oid, f)) || '');
    }
    presets = parsePresetsFile((await repo.readAt(oid, PRESETS_FILE)) || '');
  } else {
    await session.flush();
    const ctx = await project.libraryContext();
    src = session.readCanvas();
    components = ctx.components || {};
    presets = ctx.presets || '';
  }
  if (src == null) return null;
  try {
    const mjml = injectPresets(expandComponents(src, components), presets);
    const { html } = editor.Commands.run('mjml-code-to-html', { mjml }) as any;
    return { mjml: src, html: resolveAssets(String(html || '')) };
  } catch (err: any) {
    return { mjml: src, html: `<p style="font:14px sans-serif;padding:24px">Couldn't render: ${String(err?.message || err)}</p>` };
  }
}

const frame = (html: string, label: string) => {
  const f = el('iframe', { class: `${W}-preview-frame`, title: label, sandbox: 'allow-same-origin' }) as HTMLIFrameElement;
  f.srcdoc = html;
  return f;
};

export function createHistory(editor: Editor, session: Session, right: HTMLElement) {
  /* ---------------- tabs: Design | History ---------------- */
  const tabs = el('div', { class: `mjf-tabs ${W}-right-tabs`, role: 'tablist' });
  const tabDesign = el('button', { type: 'button', role: 'tab', class: 'mjf-tab', 'aria-selected': 'true' }, 'Design');
  const tabHistory = el('button', { type: 'button', role: 'tab', class: 'mjf-tab', 'aria-selected': 'false' }, 'History');
  tabs.append(tabDesign, tabHistory);
  const design = el('div', { class: `${W}-design-host`, role: 'tabpanel' });
  while (right.firstChild) design.append(right.firstChild);
  const panel = el('div', { class: `${W}-history`, role: 'tabpanel', hidden: '' });
  right.append(tabs, design, panel);

  let active: 'design' | 'history' = 'design';
  const setTab = (tab: 'design' | 'history') => {
    active = tab;
    tabDesign.setAttribute('aria-selected', String(tab === 'design'));
    tabHistory.setAttribute('aria-selected', String(tab === 'history'));
    design.hidden = tab !== 'design';
    panel.hidden = tab !== 'history';
    try {
      localStorage.setItem(HISTORY_TAB_KEY, tab);
    } catch {}
    tab === 'history' && load();
  };
  tabDesign.addEventListener('click', () => setTab('design'));
  tabHistory.addEventListener('click', () => setTab('history'));
  // Selecting something on the canvas means designing.
  editor.on('component:toggled', () => editor.getSelected() && active === 'history' && setTab('design'));

  /* ---------------- list ---------------- */
  let versions: Version[] = [];
  let selected: string | null = null;
  let loading = false;

  async function load() {
    const project = session.state.project;
    if (!project || loading) return paint();
    loading = true;
    try {
      logKey = `${project.id}@${session.state.branch}`;
      versions = await project.repo.log();
    } finally {
      loading = false;
    }
    paint();
  }

  const currentFile = (): OpenFile | null => session.state.file;

  function paint() {
    panel.innerHTML = '';
    const project = session.state.project;
    tabs.hidden = !project;
    if (!project) {
      if (active === 'history') setTab('design');
      return;
    }
    const { changes, branch } = session.state;

    // Changes since the last version.
    const now = el('section', { class: `${W}-hist-now` });
    const nowHead = el('div', { class: `${W}-hist-head` }, el('span', { class: `${W}-hist-title` }, changes.length ? 'Unsaved changes' : 'No unsaved changes'));
    now.append(nowHead);
    if (changes.length) {
      const list = el('ul', { class: `${W}-changes` });
      changes.forEach((c) => list.append(el('li', {}, el('span', { class: `${W}-dot ${W}-dot-${c.state}` }), el('span', { class: `${W}-change-path` }, c.path))));
      const discard = el('button', { type: 'button', class: `${W}-btn ${W}-btn-quiet` }, 'Discard');
      discard.addEventListener('click', discardAll);
      const save = el('button', { type: 'button', class: `${W}-btn ${W}-btn-primary` }, 'Save version…');
      save.addEventListener('click', () => editor.runCommand('mjws:save-version'));
      now.append(list, el('div', { class: `${W}-hist-actions` }, discard, save));
    } else {
      now.append(el('p', { class: `${W}-hist-note`, title: 'Edits autosave. Save version (⌘S) marks a point to come back to.' }, 'No unsaved changes'));
    }
    panel.append(now);

    const listHead = el('div', { class: `${W}-hist-head ${W}-hist-head-list` }, el('span', { class: `${W}-hist-title` }, 'Versions'), el('span', { class: `${W}-hist-branch` }, icon('branch'), el('span', {}, branch)));
    panel.append(listHead);
    const list = el('ol', { class: `${W}-versions`, 'aria-label': 'Versions, newest first' });
    versions.forEach((v, i) => {
      const isOpen = selected === v.oid;
      const item = el('li', { class: `${W}-version${isOpen ? ` ${W}-version-open` : ''}${i === 0 ? ` ${W}-version-head` : ''}` });
      const row = el('button', { type: 'button', class: `${W}-version-row`, 'aria-expanded': String(isOpen) });
      row.append(
        el('span', { class: `${W}-version-dot` }),
        el('span', { class: `${W}-version-text` }, el('span', { class: `${W}-version-msg` }, v.message), el('span', { class: `${W}-version-meta` }, `${v.author}, ${ago(v.timestamp)}${i === 0 ? ' · latest' : ''}${v.parents.length > 1 ? ' · merge' : ''}`)),
      );
      row.title = new Date(v.timestamp).toLocaleString();
      row.addEventListener('click', () => {
        selected = isOpen ? null : v.oid;
        paint();
      });
      item.append(row);
      if (isOpen) {
        const acts = el('div', { class: `${W}-version-actions` });
        const preview = el('button', { type: 'button', class: `${W}-btn` }, icon('eye'), 'Preview');
        preview.addEventListener('click', () => openPreview(v));
        const compare = el('button', { type: 'button', class: `${W}-btn` }, icon('compare'), 'Compare');
        compare.addEventListener('click', () => openCompare(v));
        const restore = el('button', { type: 'button', class: `${W}-btn` }, icon('history'), 'Restore');
        restore.addEventListener('click', () => restoreTo(v));
        acts.append(preview, compare);
        i > 0 || changes.length ? acts.append(restore) : null;
        item.append(acts);
      }
      list.append(item);
    });
    if (!versions.length) list.append(el('li', { class: `${W}-hist-note` }, 'No versions yet.'));
    panel.append(list);
  }

  async function discardAll() {
    const project = session.state.project;
    if (!project) return;
    const n = session.state.changes.length;
    if (!(await confirm('Discard changes?', `${n} file${n === 1 ? '' : 's'} go back to the last version. This can't be undone.`, 'Discard', true))) return;
    await session.flush();
    await project.repo.discard();
    await session.reload();
    toast('Changes discarded');
  }

  async function restoreTo(v: Version) {
    const project = session.state.project;
    if (!project) return;
    await session.flush();
    const dirty = await project.repo.isDirty().catch(() => false);
    const ok = await confirm(
      'Restore this version?',
      `Files go back to “${v.message}” as unsaved changes.${dirty ? ' Your current unsaved changes are replaced.' : ''} Every version stays in History.`,
      'Restore',
      dirty,
    );
    if (!ok) return;
    await project.repo.restore(v.oid);
    await session.reload();
    toast('Version restored. Save version to keep it.', { action: 'Save version', onAction: () => editor.runCommand('mjws:save-version') });
  }

  /* ---------------- overlays: preview + compare ---------------- */
  function overlay(title: string, sub: string) {
    const root = el('div', { class: `${W}-overlay`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
    const bar = el('div', { class: `${W}-overlay-bar` });
    const heading = el('div', { class: `${W}-overlay-title` }, el('b', {}, title), el('span', {}, sub));
    const tools = el('div', { class: `${W}-overlay-tools` });
    const close = el('button', { type: 'button', class: `${W}-icon-btn`, title: 'Close (Esc)', 'aria-label': 'Close' }, icon('close'));
    bar.append(heading, tools, close);
    const body = el('div', { class: `${W}-overlay-body` });
    root.append(bar, body);
    document.body.append(root);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && done();
    const done = () => {
      root.remove();
      document.removeEventListener('keydown', onKey, true);
      cleanup.forEach((fn) => fn());
    };
    const cleanup: Array<() => void> = [];
    close.addEventListener('click', done);
    document.addEventListener('keydown', onKey, true);
    setTimeout(() => close.focus());
    return { root, tools, body, done, cleanup };
  }

  /** Emails (and components) in a version, for the file picker. */
  async function filesIn(oid: string) {
    const files = await session.state.project!.repo.filesAt(oid);
    return files.filter((f) => f.endsWith('.mjml') && f !== PRESETS_FILE);
  }

  function filePicker(files: string[], current: string, onPick: (path: string) => void) {
    const select = el('select', { class: `${W}-select`, 'aria-label': 'File' }) as HTMLSelectElement;
    files.forEach((f) => select.append(el('option', { value: f, ...(f === current ? { selected: '' } : {}) }, f.replace(/\.mjml$/, ''))));
    select.addEventListener('change', () => onPick(select.value));
    return select;
  }

  async function openPreview(v: Version) {
    const file = currentFile();
    const files = await filesIn(v.oid);
    let path = file ? session.pathOf(file) : files[0];
    if (!files.includes(path)) path = files[0];
    const o = overlay(v.message, `${v.author}, ${new Date(v.timestamp).toLocaleString()}`);
    const show = async () => {
      o.body.innerHTML = '';
      const out = path ? await compileAt(editor, session, v.oid, path) : null;
      o.body.append(out ? el('div', { class: `${W}-preview-single` }, frame(out.html, 'Version preview')) : el('p', { class: `${W}-hist-note` }, 'This file isn’t in that version.'));
    };
    files.length > 1 && o.tools.append(filePicker(files, path, (p) => ((path = p), show())));
    const restore = el('button', { type: 'button', class: `${W}-btn` }, icon('history'), 'Restore this version');
    restore.addEventListener('click', () => (o.done(), restoreTo(v)));
    o.tools.append(restore);
    show();
  }

  async function openCompare(v: Version) {
    const file = currentFile();
    const files = await filesIn(v.oid);
    let path = file ? session.pathOf(file) : files[0];
    if (!files.includes(path) && file) path = session.pathOf(file);
    let mode: 'visual' | 'code' = 'visual';
    const o = overlay(`Compare with “${v.message}”`, `${ago(v.timestamp)} → now`);
    const seg = el('div', { class: `${W}-seg`, role: 'radiogroup', 'aria-label': 'View' });
    const segBtn = (m: typeof mode, label: string) => {
      const b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(m === mode) }, label);
      b.addEventListener('click', () => {
        mode = m;
        seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
        show();
      });
      return b;
    };
    seg.append(segBtn('visual', 'Visual'), segBtn('code', 'Code'));
    const allFiles = Array.from(new Set([...files, ...(file ? [session.pathOf(file)] : [])])).sort();
    allFiles.length > 1 && o.tools.append(filePicker(allFiles, path, (p) => ((path = p), show())));
    o.tools.append(seg);

    let diffEditor: any = null;
    /** The editor and its two models (disposing the editor keeps the models). */
    const disposeDiff = () => {
      const model = diffEditor?.getModel?.();
      diffEditor?.dispose();
      model?.original?.dispose();
      model?.modified?.dispose();
      diffEditor = null;
    };
    o.cleanup.push(disposeDiff);
    let showing = 0;
    const show = async () => {
      const run = ++showing;
      disposeDiff();
      o.body.innerHTML = '';
      const isCurrent = !!file && path === session.pathOf(file);
      const [before, after] = await Promise.all([
        compileAt(editor, session, v.oid, path),
        isCurrent ? compileAt(editor, session, null, path) : compileOnDisk(path),
      ]);
      if (run !== showing) return; // switched again meanwhile
      if (mode === 'visual') {
        const side = (label: string, out: { html: string } | null) =>
          el('figure', { class: `${W}-compare-side` }, el('figcaption', {}, label), out ? frame(out.html, label) : el('p', { class: `${W}-hist-note` }, 'Not in this version'));
        o.body.append(el('div', { class: `${W}-compare` }, side(v.message, before), side('Now', after)));
        return;
      }
      const host = el('div', { class: `${W}-diff` });
      o.body.append(host);
      try {
        const monaco = await loadMonaco();
        if (run !== showing) return;
        registerMjmlLanguage(monaco);
        defineMjmlTheme(monaco);
        const light = document.documentElement.getAttribute('data-mjml-theme') === 'light';
        diffEditor = monaco.editor.createDiffEditor(host, { readOnly: true, automaticLayout: true, renderSideBySide: true, theme: light ? 'mjml-light' : 'mjml-dark', minimap: { enabled: false }, fontSize: 12.5, scrollBeyondLastLine: false });
        diffEditor.setModel({
          original: monaco.editor.createModel(before?.mjml ?? '', 'mjml'),
          modified: monaco.editor.createModel(after?.mjml ?? '', 'mjml'),
        });
      } catch {
        host.append(el('p', { class: `${W}-hist-note` }, 'The code view needs Monaco, which couldn’t load (offline?).'));
      }
    };
    show();
  }

  /** Another file than the open one, as it is in the folder now. */
  async function compileOnDisk(path: string) {
    const project = session.state.project!;
    const name = path.replace(/^[^/]+\//, '').replace(/\.mjml$/, '');
    const text = await (path.startsWith(`${COMPONENTS}/`) ? project.readComponent(name) : project.readEmail(name)).catch(() => null);
    if (text == null) return null;
    const ctx = await project.libraryContext();
    try {
      const { html } = editor.Commands.run('mjml-code-to-html', { mjml: injectPresets(expandComponents(text, ctx.components || {}), ctx.presets || '') }) as any;
      return { mjml: text, html: resolveAssets(String(html || '')) };
    } catch {
      return { mjml: text, html: '' };
    }
  }

  /* ---------------- refresh ---------------- */
  // The log only changes with the project, the branch or a new version.
  let logKey = '';
  editor.on(evState, () => {
    const { project, branch } = session.state;
    const key = project ? `${project.id}@${branch}` : '';
    if (active === 'history' && key !== logKey) {
      logKey = key;
      load();
    } else paint();
  });
  editor.on('workspace:committed', () => active === 'history' && load());
  try {
    if (localStorage.getItem(HISTORY_TAB_KEY) === 'history') setTab('history');
  } catch {}
  paint();
  return { setTab, refresh: load };
}
