/**
 * Right panel: Design | Elements | History.
 *
 * Renders a multi-branch Git Graph (colored swimlanes, branch/merge curves,
 * branch ref badges, uncommitted working-tree node) and integrates
 * `@pierre/diffs` for syntax-highlighted split/unified diffs across working
 * changes, individual commits, and version-vs-now comparisons (loaded with
 * the first diff opened).
 */
import type { Editor } from 'grapesjs';
import { resolveAssets } from '../../library/context';
import { lazy } from '../../core/lazy';
import { compileMah } from '../../mah';
import { ensureSass } from '../../mah/editor';
import { placeholderTemplateImages } from '../../templating/templateImages';
import type { Shell } from '../../ui/shell';
import { CommitFileDiff, GraphVersion } from '../git';
import { evState, OpenFile, Session } from '../session';
import { COMPONENTS } from '../workspace';
import { DiffStyleMode, readDiffStyle } from './diffStyle';
import type { MountedDiffHandle } from './diffView';
import {
  computeGitGraph,
  GitGraphRow,
  GRAPH_COLORS,
  graphWidthFor,
  renderContinuationRailHtml,
  renderGraphCellHtml,
  WORKING_TREE_OID,
} from './gitGraph';
import { ago, confirm, el, icon, toast, W } from './kit';

const loadDiffView = lazy(() => import('./diffView'));
const isVisualFile = (path: string) => path.endsWith('.mah');

/** Compile a `.mah` file as it was at `oid` (`null` = current working tree). */
async function compileAt(editor: Editor, session: Session, oid: string | null, path: string) {
  const project = session.state.project!;
  const repo = project.repo;

  if (!path.endsWith('.mah')) return null;
  let files: Record<string, string> = {};
  if (oid) {
    const all = await repo.filesAt(oid);
    for (const f of all) {
      if (f.endsWith('.mah') || /\.(s[ac]ss|css)$/i.test(f)) {
        const text = await repo.readAt(oid, f);
        if (text != null) files[f] = text;
      }
    }
  } else {
    await session.flush();
    files = await session.mahFiles();
  }
  const src = files[path];
  if (src == null) return null;
  try {
    if (Object.keys(files).some((k) => /\.s[ac]ss$/i.test(k))) await ensureSass();
    const res = compileMah(path, { readFile: (p) => files[p] });
    return { src, html: placeholderTemplateImages(resolveAssets(res.html, editor), editor) };
  } catch (err: any) {
    return { src, html: `<p style="font:14px sans-serif;padding:24px">Couldn't render: ${String(err?.message || err)}</p>` };
  }

}

const frame = (html: string, label: string) => {
  const f = el('iframe', { class: `${W}-preview-frame`, title: label, sandbox: 'allow-same-origin' }) as HTMLIFrameElement;
  f.srcdoc = html;
  return f;
};

const shortOid = (oid: string) => oid.slice(0, 7);
const badgeChar = (state: CommitFileDiff['state']) => (state === 'added' ? 'A' : state === 'deleted' ? 'D' : 'M');

/** Where a history view is shown: the right panel's History tab or the code view's Graph. */
export interface HistoryHost {
  /** The view is on screen (only then is the log read). */
  isActive(): boolean;
  /** Painted with or without an open project. */
  onProject?(open: boolean): void;
}

export interface HistoryView {
  panel: HTMLElement;
  refresh(): Promise<void>;
  /** Uncommitted changes as diffs, starting at `path`. */
  openWorkingDiff(path?: string): Promise<void>;
}

/** History in the right panel (Design | Elements | History). */
export function createHistory(editor: Editor, session: Session, shell: Shell): HistoryView {
  const tabBtn = () => shell.right.querySelector<HTMLElement>('.mjf-tab[data-tab="history"]');
  const view = createHistoryView(editor, session, {
    isActive: () => shell.getRightTab() === 'history',
    onProject: (open) => {
      const btn = tabBtn();
      btn && (btn.hidden = !open);
      if (!open && shell.getRightTab() === 'history') shell.setRightTab('design');
    },
  });
  shell.addRightTab('history', 'History', view.panel, () => void view.refresh(), { order: 2 });
  return view;
}

/** The Git graph with working changes, versions, diffs and restore, for any host. */
export function createHistoryView(editor: Editor, session: Session, host: HistoryHost): HistoryView {
  const panel = el('div', { class: `mjf-tabpanel ${W}-history` });
  const isActive = () => host.isActive();
  // Stays while the graph repaints, so typing isn't interrupted.
  const find = el('div', { class: 'mjf-search', style: 'position: static;' });
  const findInput = el('input', { type: 'search', placeholder: 'Search versions', 'aria-label': 'Search versions', spellcheck: 'false' }) as HTMLInputElement;
  const noHits = el('p', { class: `${W}-hist-note`, style: 'padding: 12px 16px;' });
  find.append(el('label', { class: 'mjf-input' }, el('span', { class: 'mjf-lab mjf-lab-static' }, icon('search')), findInput));
  /** Hide the versions without every word typed. */
  const applyFind = () => {
    const words = findInput.value.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    panel.querySelectorAll<HTMLElement>(`.${W}-gnode`).forEach((li) => {
      const hit = words.every((w) => (li.dataset.find || '').includes(w));
      li.style.display = hit ? '' : 'none';
      hit && shown++;
    });
    noHits.textContent = `No version with “${findInput.value.trim()}”`;
    words.length && !shown ? panel.append(noHits) : noHits.remove();
  };
  findInput.addEventListener('input', applyFind);
  findInput.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      if (!findInput.value) return findInput.blur();
      findInput.value = '';
      applyFind();
    } else if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      Array.from(panel.querySelectorAll<HTMLElement>(`.${W}-gnode-row`)).find((b) => b.offsetParent)?.focus();
    }
  });

  /* ---------------- state ---------------- */
  let commits: GraphVersion[] = [];
  let headOid: string | null = null;
  let allBranches = true;
  let selected: string | null = null;
  let loading = false;
  const commitDiffCache = new Map<string, CommitFileDiff[]>();
  const commitDiffLoading = new Set<string>();

  async function load() {
    const project = session.state.project;
    if (!project || loading) return paint();
    loading = true;
    try {
      logKey = `${project.id}@${session.state.branch}:${allBranches ? 'all' : 'cur'}`;
      commitDiffCache.clear();
      if (allBranches) {
        const g = await project.repo.graphLog();
        commits = g.commits;
        headOid = g.headOid;
      } else {
        const [log, branches, head] = await Promise.all([project.repo.log(), project.repo.branchRefs(), project.repo.head()]);
        const refsByOid = new Map<string, typeof branches>();
        branches.forEach((b) => {
          const list = refsByOid.get(b.oid) || (refsByOid.set(b.oid, []), refsByOid.get(b.oid)!);
          list.push(b);
        });
        commits = log.map((v) => ({ ...v, refs: refsByOid.get(v.oid) || [] }));
        headOid = head;
      }
    } finally {
      loading = false;
    }
    paint();
  }

  async function ensureCommitDiffs(v: GraphVersion): Promise<CommitFileDiff[]> {
    const cached = commitDiffCache.get(v.oid);
    if (cached) return cached;
    const project = session.state.project;
    if (!project) return [];
    commitDiffLoading.add(v.oid);
    paint();
    try {
      const diffs = await project.repo.diffCommits(v.parents[0] ?? null, v.oid);
      commitDiffCache.set(v.oid, diffs);
      return diffs;
    } finally {
      commitDiffLoading.delete(v.oid);
      paint();
    }
  }

  const currentFile = (): OpenFile | null => session.state.file;

  function paint() {
    Array.from(panel.children).forEach((c) => c === find || c.remove());
    const project = session.state.project;
    host.onProject?.(!!project);
    find.hidden = !project;
    if (!project) return;
    find.parentElement || panel.append(find);
    const { changes, branch } = session.state;

    // Header: Git Graph title + All/Current scope toggle + branch pill.
    const topBar = el('div', { class: `${W}-hist-bar` });
    const branchBadge = el('span', { class: `${W}-hist-branch`, title: `Current branch: ${branch}` }, icon('branch'), el('span', {}, branch));
    const scopeSeg = el('div', { class: `${W}-seg ${W}-hist-scope`, role: 'radiogroup', 'aria-label': 'Graph branches' });
    const mkScope = (all: boolean, label: string) => {
      const b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(allBranches === all) }, label);
      b.addEventListener('click', () => {
        if (allBranches === all) return;
        allBranches = all;
        void load();
      });
      return b;
    };
    scopeSeg.append(mkScope(true, 'All'), mkScope(false, 'Branch'));
    topBar.append(branchBadge, scopeSeg);
    panel.prepend(topBar);

    const layout = computeGitGraph(commits, { headOid, hasWorkingChanges: changes.length > 0 });
    const railW = graphWidthFor(layout.laneCount);

    const list = el('ol', { class: `${W}-graph-list`, 'aria-label': 'Git commit graph, newest first' });

    for (const row of layout.rows) {
      if (row.isWorkingTree) {
        list.append(renderWorkingTreeRow(row, layout.laneCount, railW));
      } else if (row.commit) {
        list.append(renderCommitRow(row, row.commit, layout.laneCount, railW));
      }
    }

    if (!layout.rows.length) {
      list.append(el('li', { class: `${W}-hist-note`, style: 'padding: 12px 16px;' }, 'No versions yet. Save a version (⌘S) to start the git history.'));
    }
    panel.append(list);
    applyFind();
  }

  function renderWorkingTreeRow(row: GitGraphRow, laneCount: number, railW: number) {
    const changes = session.state.changes;
    const isOpen = selected === WORKING_TREE_OID || selected === null;
    const li = el('li', { class: `${W}-gnode ${W}-gnode-wip${isOpen ? ` ${W}-gnode-open` : ''}`, 'data-find': `uncommitted changes ${changes.map((c) => c.path).join(' ')}`.toLowerCase() });

    const btn = el('button', { type: 'button', class: `${W}-gnode-row`, 'aria-expanded': String(isOpen) });
    const rail = el('span', { class: `${W}-graph-rail`, style: `width:${railW}px`, html: renderGraphCellHtml(row, laneCount) + renderContinuationRailHtml(row, laneCount) });
    const text = el(
      'span',
      { class: `${W}-gnode-body` },
      el(
        'span',
        { class: `${W}-gnode-head` },
        el('span', { class: `${W}-gnode-msg ${W}-gnode-msg-wip` }, `Uncommitted changes`),
        el('span', { class: `${W}-gnode-count` }, `${changes.length}`),
      ),
      el('span', { class: `${W}-gnode-meta` }, `${changes.length} changed file${changes.length === 1 ? '' : 's'} · click a file to view diff`),
    );
    btn.append(rail, text);
    btn.addEventListener('click', () => {
      selected = isOpen ? '__none__' : WORKING_TREE_OID;
      paint();
    });
    li.append(btn);

    if (isOpen) {
      const drawer = el('div', { class: `${W}-gnode-drawer` });
      const contRail = el('span', { class: `${W}-graph-rail ${W}-graph-rail-cont`, style: `width:${railW}px`, html: renderContinuationRailHtml(row, laneCount) });
      const content = el('div', { class: `${W}-gnode-drawer-inner` });

      const filesList = el('ul', { class: `${W}-diff-files` });
      changes.forEach((c) => {
        if (c.state === 'unmodified') return;
        const fbtn = el(
          'button',
          { type: 'button', class: `${W}-diff-file-btn`, title: `View diff for ${c.path}` },
          el('span', { class: `${W}-diff-badge ${W}-diff-badge-${c.state}` }, badgeChar(c.state)),
          el('span', { class: `${W}-diff-file-path` }, c.path),
        );
        fbtn.addEventListener('click', () => void openWorkingDiff(c.path));
        filesList.append(el('li', {}, fbtn));
      });

      const acts = el('div', { class: `${W}-gnode-actions` });
      const diffBtn = el('button', { type: 'button', class: `${W}-btn` }, icon('compare'), 'Diff');
      diffBtn.addEventListener('click', () => void openWorkingDiff());
      const discardBtn = el('button', { type: 'button', class: `${W}-btn ${W}-btn-quiet` }, 'Discard');
      discardBtn.addEventListener('click', () => void discardAll());
      const saveBtn = el('button', { type: 'button', class: `${W}-btn ${W}-btn-primary` }, 'Save…');
      saveBtn.addEventListener('click', () => editor.runCommand('mjws:save-version'));
      acts.append(diffBtn, discardBtn, saveBtn);

      content.append(filesList, acts);
      drawer.append(contRail, content);
      li.append(drawer);
    }

    return li;
  }

  function renderCommitRow(row: GitGraphRow, v: GraphVersion, laneCount: number, railW: number) {
    const isOpen = selected === v.oid;
    const isCurrentHead = v.oid === headOid;
    const li = el('li', { class: `${W}-gnode${isOpen ? ` ${W}-gnode-open` : ''}${isCurrentHead ? ` ${W}-gnode-head` : ''}` });
    const files = commitDiffCache.get(v.oid)?.map((d) => d.path) || [];
    li.dataset.find = [v.message, v.author, v.oid, new Date(v.timestamp).toLocaleString(), ago(v.timestamp), ...v.refs.map((r) => r.name), ...files].join(' ').toLowerCase();

    const btn = el('button', { type: 'button', class: `${W}-gnode-row`, 'aria-expanded': String(isOpen), title: `${v.message}\n${v.oid}\n${new Date(v.timestamp).toLocaleString()}` });
    const rail = el('span', { class: `${W}-graph-rail`, style: `width:${railW}px`, html: renderGraphCellHtml(row, laneCount) + renderContinuationRailHtml(row, laneCount) });

    const laneColor = GRAPH_COLORS[row.color % GRAPH_COLORS.length];
    const refsEl = el('span', { class: `${W}-gnode-refs` });
    v.refs.forEach((r) => {
      const pill = el(
        'span',
        {
          class: `${W}-ref-pill${r.current ? ` ${W}-ref-pill-cur` : ''}`,
          style: r.current ? `--ref-color:${laneColor}` : undefined,
        },
        r.name,
      );
      refsEl.append(pill);
    });

    const headRow = el('span', { class: `${W}-gnode-head` });
    if (v.refs.length) headRow.append(refsEl);
    headRow.append(el('span', { class: `${W}-gnode-msg` }, v.message));

    const meta = el(
      'span',
      { class: `${W}-gnode-meta` },
      el('code', { class: `${W}-gnode-sha` }, shortOid(v.oid)),
      ` · ${v.author} · ${ago(v.timestamp)}${v.parents.length > 1 ? ' · merge' : ''}`,
    );

    const body = el('span', { class: `${W}-gnode-body` }, headRow, meta);
    btn.append(rail, body);
    btn.addEventListener('click', () => {
      selected = isOpen ? null : v.oid;
      paint();
      if (!isOpen && !commitDiffCache.has(v.oid)) void ensureCommitDiffs(v);
    });
    li.append(btn);

    if (isOpen) {
      const drawer = el('div', { class: `${W}-gnode-drawer` });
      const contRail = el('span', { class: `${W}-graph-rail ${W}-graph-rail-cont`, style: `width:${railW}px`, html: renderContinuationRailHtml(row, laneCount) });
      const content = el('div', { class: `${W}-gnode-drawer-inner` });

      const diffs = commitDiffCache.get(v.oid);
      if (commitDiffLoading.has(v.oid)) {
        content.append(el('p', { class: `${W}-hist-note` }, 'Loading changes…'));
      } else if (diffs && diffs.length) {
        const filesList = el('ul', { class: `${W}-diff-files` });
        diffs.forEach((d) => {
          const fbtn = el(
            'button',
            { type: 'button', class: `${W}-diff-file-btn`, title: `View diff for ${d.path}` },
            el('span', { class: `${W}-diff-badge ${W}-diff-badge-${d.state}` }, badgeChar(d.state)),
            el('span', { class: `${W}-diff-file-path` }, d.path),
          );
          fbtn.addEventListener('click', () => void openCommitDiff(v, d.path));
          filesList.append(el('li', {}, fbtn));
        });
        content.append(filesList);
      } else if (diffs) {
        content.append(el('p', { class: `${W}-hist-note` }, 'No file changes in this commit.'));
      }

      const acts = el('div', { class: `${W}-gnode-actions` });
      const diffBtn = el('button', { type: 'button', class: `${W}-btn` }, icon('code'), 'Diff');
      diffBtn.addEventListener('click', () => void openCommitDiff(v));
      const previewBtn = el('button', { type: 'button', class: `${W}-btn` }, icon('eye'), 'Preview');
      previewBtn.addEventListener('click', () => void openPreview(v));
      const compareBtn = el('button', { type: 'button', class: `${W}-btn` }, icon('compare'), 'vs Now');
      compareBtn.addEventListener('click', () => void openCompareToNow(v));
      acts.append(diffBtn, previewBtn, compareBtn);
      if (!isCurrentHead || session.state.changes.length > 0) {
        const restoreBtn = el('button', { type: 'button', class: `${W}-btn` }, icon('history'), 'Restore');
        restoreBtn.addEventListener('click', () => void restoreTo(v));
        acts.append(restoreBtn);
      }
      content.append(acts);
      drawer.append(contRail, content);
      li.append(drawer);
    }

    return li;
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

  async function restoreTo(v: GraphVersion) {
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

  /* ---------------- overlays: @pierre/diffs + visual preview/compare ---------------- */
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
    const cleanup: Array<() => void> = [];
    const done = () => {
      root.remove();
      document.removeEventListener('keydown', onKey, true);
      cleanup.forEach((fn) => fn());
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && done();
    close.addEventListener('click', done);
    document.addEventListener('keydown', onKey, true);
    setTimeout(() => close.focus());
    return { root, tools, body, done, cleanup };
  }

  /** Multi-file `@pierre/diffs` inspector (for working changes, a commit vs parent, or a commit vs now). */
  function openDiffOverlay(opts: {
    title: string;
    subtitle: string;
    diffs: CommitFileDiff[];
    initialPath?: string;
    visualPair?: (path: string) => Promise<{ beforeLabel: string; afterLabel: string; beforeHtml: string | null; afterHtml: string | null }>;
    extraTools?: HTMLElement[];
  }) {
    const o = overlay(opts.title, opts.subtitle);
    if (!opts.diffs.length) {
      o.body.append(el('p', { class: `${W}-diff-empty` }, 'No changed files to display.'));
      return;
    }

    let activePath = opts.initialPath && opts.diffs.some((d) => d.path === opts.initialPath) ? opts.initialPath : opts.diffs[0].path;
    let diffStyle: DiffStyleMode = readDiffStyle();
    let viewMode: 'code' | 'visual' = 'code';
    let mountedDiff: MountedDiffHandle | null = null;
    o.cleanup.push(() => {
      renderSeq++;
      mountedDiff?.cleanUp();
    });

    // Split | Unified toggle
    const styleSeg = el('div', { class: `${W}-seg`, role: 'radiogroup', 'aria-label': 'Diff layout' });
    const mkStyleBtn = (m: DiffStyleMode, label: string) => {
      const b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(diffStyle === m) }, label);
      b.addEventListener('click', () => {
        diffStyle = m;
        styleSeg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
        mountedDiff?.setDiffStyle(m);
      });
      return b;
    };
    styleSeg.append(mkStyleBtn('split', 'Split'), mkStyleBtn('unified', 'Unified'));

    // Optional Code | Visual toggle when visual comparison is available
    const modeSeg = el('div', { class: `${W}-seg`, role: 'radiogroup', 'aria-label': 'View mode' });
    const mkModeBtn = (m: 'code' | 'visual', label: string) => {
      const b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(viewMode === m) }, label);
      b.addEventListener('click', () => {
        if (viewMode === m) return;
        viewMode = m;
        modeSeg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
        void renderActive();
      });
      return b;
    };
    modeSeg.append(mkModeBtn('code', 'Diff'), mkModeBtn('visual', 'Visual'));
    if (opts.visualPair) o.tools.append(modeSeg);
    o.tools.append(styleSeg);
    opts.extraTools?.forEach((t) => o.tools.append(t));

    // Layout: changed-files sidebar + diff/visual canvas
    const shellEl = el('div', { class: `${W}-diff-shell` });
    const fileNav = el('aside', { class: `${W}-diff-nav`, 'aria-label': 'Changed files' });
    const pane = el('div', { class: `${W}-diff-pane` });

    const paintNav = () => {
      fileNav.innerHTML = '';
      fileNav.append(el('div', { class: `${W}-diff-nav-head` }, `${opts.diffs.length} changed file${opts.diffs.length === 1 ? '' : 's'}`));
      const ul = el('ul', { class: `${W}-diff-files` });
      opts.diffs.forEach((d) => {
        const b = el(
          'button',
          { type: 'button', class: `${W}-diff-file-btn${d.path === activePath ? ` ${W}-diff-file-active` : ''}`, title: d.path },
          el('span', { class: `${W}-diff-badge ${W}-diff-badge-${d.state}` }, badgeChar(d.state)),
          el('span', { class: `${W}-diff-file-path` }, d.path),
        );
        b.addEventListener('click', () => {
          activePath = d.path;
          paintNav();
          void renderActive();
        });
        ul.append(el('li', {}, b));
      });
      fileNav.append(ul);
    };

    let renderSeq = 0;
    const renderActive = async () => {
      const seq = ++renderSeq;
      mountedDiff?.cleanUp();
      mountedDiff = null;
      pane.innerHTML = '';

      const active = opts.diffs.find((d) => d.path === activePath) || opts.diffs[0];
      const canVisual = !!opts.visualPair && isVisualFile(active.path);
      modeSeg.hidden = !canVisual;
      if (!canVisual && viewMode === 'visual') {
        viewMode = 'code';
        modeSeg.querySelectorAll('button').forEach((x, idx) => x.setAttribute('aria-checked', String(idx === 0)));
      }
      styleSeg.hidden = viewMode === 'visual';

      if (viewMode === 'visual' && opts.visualPair && canVisual) {
        pane.append(el('p', { class: `${W}-diff-empty` }, 'Rendering visual comparison…'));
        const pair = await opts.visualPair(active.path);
        if (seq !== renderSeq) return;
        pane.innerHTML = '';
        const side = (label: string, html: string | null) =>
          el('figure', { class: `${W}-compare-side` }, el('figcaption', {}, label), html ? frame(html, label) : el('p', { class: `${W}-hist-note` }, 'Not in this version'));
        pane.append(el('div', { class: `${W}-compare` }, side(pair.beforeLabel, pair.beforeHtml), side(pair.afterLabel, pair.afterHtml)));
        return;
      }

      const diffHost = el('div', { class: `${W}-pierre-diff` });
      pane.append(diffHost);
      const view = await loadDiffView().catch(() => null);
      if (seq !== renderSeq) return;
      if (!view) {
        diffHost.append(el('p', { class: `${W}-diff-empty` }, 'The diff view didn’t load. Reload the page and try again.'));
        return;
      }
      mountedDiff = view.mountPierreDiff(diffHost, {
        path: active.path,
        before: active.before,
        after: active.after,
        binary: active.binary,
        diffStyle,
      });
    };

    if (opts.diffs.length > 1) {
      paintNav();
      shellEl.append(fileNav);
    }
    shellEl.append(pane);
    o.body.append(shellEl);
    void renderActive();
  }

  async function openWorkingDiff(initialPath?: string) {
    const project = session.state.project;
    if (!project) return;
    await session.flush();
    const diffs = await project.repo.workingDiff();
    const saveBtn = el('button', { type: 'button', class: `${W}-btn ${W}-btn-primary` }, 'Save version…');
    saveBtn.addEventListener('click', () => editor.runCommand('mjws:save-version'));
    openDiffOverlay({
      title: 'Uncommitted changes',
      subtitle: `${session.state.branch} · working tree vs HEAD`,
      diffs,
      initialPath,
      extraTools: [saveBtn],
      visualPair: async (path) => {
        const [before, after] = await Promise.all([
          headOid ? compileAt(editor, session, headOid, path) : Promise.resolve(null),
          compileAt(editor, session, null, path),
        ]);
        return {
          beforeLabel: `HEAD (${headOid ? shortOid(headOid) : 'empty'})`,
          afterLabel: 'Working tree',
          beforeHtml: before?.html ?? null,
          afterHtml: after?.html ?? null,
        };
      },
    });
  }

  async function openCommitDiff(v: GraphVersion, initialPath?: string) {
    const diffs = await ensureCommitDiffs(v);
    const parent = v.parents[0] ?? null;
    openDiffOverlay({
      title: v.message,
      subtitle: `${shortOid(v.oid)} · ${v.author} · ${new Date(v.timestamp).toLocaleString()}`,
      diffs,
      initialPath,
      visualPair: async (path) => {
        const [before, after] = await Promise.all([
          parent ? compileAt(editor, session, parent, path) : Promise.resolve(null),
          compileAt(editor, session, v.oid, path),
        ]);
        return {
          beforeLabel: parent ? `Parent (${shortOid(parent)})` : 'Empty',
          afterLabel: `${v.message} (${shortOid(v.oid)})`,
          beforeHtml: before?.html ?? null,
          afterHtml: after?.html ?? null,
        };
      },
    });
  }

  async function openCompareToNow(v: GraphVersion) {
    const project = session.state.project;
    if (!project) return;
    await session.flush();
    const [commitFiles, nowEmails, nowComps, nowStyles] = await Promise.all([
      project.repo.filesAt(v.oid),
      project.emails(),
      project.components(),
      project.stylesheets(),
    ]);
    const nowPaths = new Set<string>([
      ...nowEmails.map((n) => project.emailPath(n)),
      ...nowComps.map((n) => project.componentPath(n)),
      ...nowStyles,
    ]);
    const allPaths = Array.from(new Set([...commitFiles.filter((f) => isVisualFile(f) || /\.(s[ac]ss|css|json)$/i.test(f)), ...Array.from(nowPaths)])).sort();
    const diffs: CommitFileDiff[] = [];
    for (const p of allPaths) {
      const before = await project.repo.readAt(v.oid, p);
      let after: string | null = null;
      if (nowPaths.has(p)) {
        if (p.startsWith('styles/')) after = await project.readStylesheet(p).catch(() => null);
        else if (p.startsWith(`${COMPONENTS}/`)) {
          const leaf = p.slice(COMPONENTS.length + 1);
          after = await project.readComponent(leaf).catch(() => null);
        } else if (p.startsWith('emails/')) {
          const leaf = p.slice('emails/'.length);
          after = await project.readEmail(leaf).catch(() => null);
        }
      }
      if (before === after) continue;
      const state: CommitFileDiff['state'] = before == null ? 'added' : after == null ? 'deleted' : 'modified';
      diffs.push({ path: p, state, before, after, binary: false });
    }
    const file = currentFile();
    openDiffOverlay({
      title: `Compare “${v.message}” → Now`,
      subtitle: `${shortOid(v.oid)} (${ago(v.timestamp)}) → working tree`,
      diffs,
      initialPath: file ? session.pathOf(file) : undefined,
      visualPair: async (path) => {
        const [before, after] = await Promise.all([compileAt(editor, session, v.oid, path), compileAt(editor, session, null, path)]);
        return {
          beforeLabel: `${v.message} (${shortOid(v.oid)})`,
          afterLabel: 'Now',
          beforeHtml: before?.html ?? null,
          afterHtml: after?.html ?? null,
        };
      },
    });
  }

  /** Visual preview of an email/component at commit `v`. */
  async function openPreview(v: GraphVersion) {
    const file = currentFile();
    const files = (await session.state.project!.repo.filesAt(v.oid)).filter(isVisualFile);
    let path = file ? session.pathOf(file) : files[0];
    if (!files.includes(path)) path = files[0];
    const o = overlay(v.message, `${shortOid(v.oid)} · ${v.author}, ${new Date(v.timestamp).toLocaleString()}`);
    const show = async () => {
      o.body.innerHTML = '';
      const out = path ? await compileAt(editor, session, v.oid, path) : null;
      o.body.append(out ? el('div', { class: `${W}-preview-single` }, frame(out.html, 'Version preview')) : el('p', { class: `${W}-diff-empty` }, 'This file isn’t in that version.'));
    };
    if (files.length > 1) {
      const select = el('select', { class: `${W}-select`, 'aria-label': 'File' }) as HTMLSelectElement;
      files.forEach((f) => select.append(el('option', { value: f, ...(f === path ? { selected: '' } : {}) }, f)));
      select.addEventListener('change', () => ((path = select.value), void show()));
      o.tools.append(select);
    }
    const restore = el('button', { type: 'button', class: `${W}-btn` }, icon('history'), 'Restore this version');
    restore.addEventListener('click', () => (o.done(), void restoreTo(v)));
    o.tools.append(restore);
    void show();
  }

  /* ---------------- refresh ---------------- */
  let logKey = '';
  editor.on(evState, () => {
    const { project, branch } = session.state;
    const key = project ? `${project.id}@${branch}:${allBranches ? 'all' : 'cur'}` : '';
    if (isActive() && key !== logKey) {
      logKey = key;
      void load();
    } else paint();
  });
  editor.on('workspace:committed', () => isActive() && void load());
  paint();
  return { panel, refresh: load, openWorkingDiff };
}
