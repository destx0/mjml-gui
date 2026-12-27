/**
 * The Search view beside the code (Ctrl+Shift+F): find, and replace, across
 * every file; the hits by file (click one to open it there). At the foot, in
 * Studio, the batch: every email (or, while searching, the ones that match) through the
 * tools into one zip, as set or minified.
 */
import { SEP, setContext, tidy, titled } from '../core/contextMenu';
import { SearchHit, SearchQuery, compileQuery, findAll } from './textSearch';
import { uiIcon } from '../icons';

export interface SearchFile {
  key: string;
  /** File name. */
  name: string;
  /** Its folder (relative), '' at the top. */
  dir: string;
  text: string;
}

/** What a replace did in one file; null: nothing. */
export type Replaced = {
  count: number;
  /** Puts the file back; false when it changed since, or is gone. */
  undo: () => Promise<boolean>;
} | null;

export interface SearchPanelOptions {
  cls: string;
  /** What the search box says when empty. */
  label: string;
  /** Every file with its text (read from disk when not yet). */
  files: () => Promise<SearchFile[]>;
  open: (key: string, start: number, end: number) => void;
  /** Replaces in one file. */
  replaceIn: (key: string, re: RegExp, replacement: string, regex: boolean) => Promise<Replaced>;
  batch?: {
    /** `keys` null for every email. */
    exportZip: (keys: string[] | null, minify: boolean) => void;
    /** How many emails there are (for the labels). */
    count: () => number;
  };
  /** A replace finished: for the page to say so. `undo` puts every file back; it resolves to how many it couldn't. */
  replaced?: (count: number, files: number, undo: () => Promise<number>) => void;
}

const MAX_HITS = 2000;
const SHOWN_PER_FILE = 200;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function createSearchPanel(opts: SearchPanelOptions) {
  const c = `${opts.cls}-search`;
  const mk = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = '') => {
    const e = document.createElement(tag);
    e.className = cls;
    if (text) e.textContent = text;
    return e;
  };
  const el = mk('div', c);
  el.hidden = true;

  const row1 = mk('div', `${c}-row`);
  const twist = mk('button', `${c}-twist`);
  twist.type = 'button';
  twist.title = 'Replace';
  twist.setAttribute('aria-expanded', 'false');
  twist.innerHTML = uiIcon('chevronRight').replace('<svg ', '<svg width="10" height="10" ');
  const qBox = mk('div', `${c}-box`);
  const query = mk('input', `${c}-input`) as HTMLInputElement;
  query.placeholder = opts.label;
  query.spellcheck = false;
  query.setAttribute('aria-label', opts.label);
  const toggle = (label: string, title: string) => {
    const b = mk('button', `${c}-opt`, label);
    b.type = 'button';
    b.title = title;
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => {
      b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
      run();
      query.focus();
    });
    return b;
  };
  const optCase = toggle('Aa', 'Match case');
  const optWord = toggle('ab', 'Whole word');
  const optRe = toggle('.*', 'Regular expression (the replacement can use $1)');
  qBox.append(query, optCase, optWord, optRe);
  row1.append(twist, qBox);

  const row2 = mk('div', `${c}-row ${c}-replace-row`);
  row2.hidden = true;
  const rBox = mk('div', `${c}-box`);
  const repl = mk('input', `${c}-input`) as HTMLInputElement;
  repl.placeholder = 'Replace with';
  repl.spellcheck = false;
  repl.setAttribute('aria-label', 'Replace with');
  rBox.append(repl);
  const replAll = mk('button', `${c}-replall`, 'All');
  replAll.type = 'button';
  replAll.title = 'Replace every hit in every file (asks once more)';
  row2.append(mk('span', `${c}-twist-gap`), rBox, replAll);

  const summary = mk('div', `${c}-summary`);
  const list = mk('div', `${c}-list`);
  list.setAttribute('role', 'tree');
  const foot = mk('div', `${c}-foot`);
  const minBtn = mk('button', `${c}-batch`);
  minBtn.type = 'button';
  const expBtn = mk('button', `${c}-batch`);
  expBtn.type = 'button';
  foot.append(minBtn, expBtn);
  el.append(row1, row2, summary, list);
  if (opts.batch) el.append(foot);

  const q = (): SearchQuery => ({
    text: query.value,
    caseSensitive: optCase.getAttribute('aria-pressed') === 'true',
    wholeWord: optWord.getAttribute('aria-pressed') === 'true',
    regex: optRe.getAttribute('aria-pressed') === 'true',
  });
  let results: Array<{ file: SearchFile; hits: SearchHit[] }> = [];
  let compiled: RegExp | null = null;
  const closed = new Set<string>();
  let seq = 0;
  /** The hits on screen are another search's: nothing is replaced by them. */
  let stale = false;
  /** What the last replace did: shown while nothing matches any more. */
  let note = '';

  let armed = 0;
  /** The question on “All” was about another search or text: it asks again. */
  const disarm = () => {
    clearTimeout(armed);
    armed = 0;
    replAll.textContent = 'All';
    replAll.classList.remove('is-armed');
  };

  const paintFoot = () => {
    if (!opts.batch) return;
    const matching = compiled ? results.length : 0;
    const n = compiled ? matching : opts.batch.count();
    const what = compiled ? `${n} matching` : `all ${n}`;
    minBtn.textContent = `Minify ${what} → zip`;
    minBtn.title = `Every ${compiled ? 'matching ' : ''}email through the tools with Minify on, in one zip`;
    expBtn.textContent = `Export ${what} → zip`;
    expBtn.title = `Every ${compiled ? 'matching ' : ''}email through the tools as set, in one zip`;
    minBtn.disabled = expBtn.disabled = n === 0;
  };
  const keys = () => (compiled ? results.map((r) => r.file.key) : null);
  minBtn.addEventListener('click', () => opts.batch?.exportZip(keys(), true));
  expBtn.addEventListener('click', () => opts.batch?.exportZip(keys(), false));

  const paint = () => {
    list.replaceChildren();
    const total = results.reduce((n, r) => n + r.hits.length, 0);
    for (const { file, hits } of results) {
      const head = mk('div', `${c}-file`);
      head.setAttribute('role', 'treeitem');
      head.setAttribute('aria-expanded', String(!closed.has(file.key)));
      head.title = file.dir ? `${file.dir}/${file.name}` : file.name;
      head.innerHTML = `${uiIcon('chevronRight', `${c}-ftwist`).replace('<svg ', '<svg width="10" height="10" ')}<span class="${c}-fname">${esc(file.name)}</span><span class="${c}-fdir">${esc(file.dir)}</span><span class="${c}-fcount">${hits.length}${hits.length >= MAX_HITS ? '+' : ''}</span>`;
      if (!row2.hidden) {
        const rb = mk('button', `${c}-frepl`, 'Replace');
        rb.type = 'button';
        rb.title = `Replace the hits in ${file.name}`;
        rb.addEventListener('click', (e) => {
          e.stopPropagation();
          void replaceKeys([file.key]);
        });
        head.append(rb);
      }
      head.addEventListener('click', () => {
        closed.has(file.key) ? closed.delete(file.key) : closed.add(file.key);
        paint();
      });
      setContext(head, () =>
        tidy([
          titled(file.key.split('/').pop()!, 'code', `${hits.length} ${hits.length === 1 ? 'result' : 'results'}`),
          { label: closed.has(file.key) ? 'Show its results' : 'Hide its results', icon: 'eye', run: () => head.click() },
          { label: 'Open the file', icon: 'code', run: () => hits[0] && opts.open(file.key, hits[0].start, hits[0].end) },
          SEP,
          !row2.hidden && { label: 'Replace in this file', icon: 'check', run: () => void replaceKeys([file.key]) },
        ]),
      );
      list.append(head);
      if (closed.has(file.key)) continue;
      for (const hit of hits.slice(0, SHOWN_PER_FILE)) {
        const r = mk('div', `${c}-hit`);
        r.setAttribute('role', 'treeitem');
        r.tabIndex = -1;
        r.title = `Line ${hit.line}`;
        r.innerHTML = `<span class="${c}-ln">${hit.line}</span><span class="${c}-text">${esc(hit.before)}<mark>${esc(hit.match)}</mark>${esc(hit.after)}</span>`;
        r.addEventListener('click', () => opts.open(file.key, hit.start, hit.end));
        setContext(r, () => [
          titled(hit.match.trim().slice(0, 36) || 'Result', 'search', file.key.split('/').pop()),
          { label: 'Open here', icon: 'code', hint: `Line ${hit.line}`, run: () => opts.open(file.key, hit.start, hit.end) },
          { label: 'Copy this line', icon: 'copy', run: () => navigator.clipboard?.writeText(`${hit.before}${hit.match}${hit.after}`.trim()) },
        ]);
        list.append(r);
      }
      if (hits.length > SHOWN_PER_FILE) list.append(mk('div', `${c}-more`, `+${hits.length - SHOWN_PER_FILE} more in this file`));
    }
    if (compiled) summary.textContent = total ? `${total}${total >= MAX_HITS ? '+' : ''} ${total === 1 ? 'result' : 'results'} in ${results.length} ${results.length === 1 ? 'file' : 'files'}` : note || 'No results';
    paintFoot();
  };

  const run = async () => {
    const my = ++seq;
    disarm();
    stale = true;
    const re = compileQuery(q());
    summary.classList.remove('is-error');
    if (!re) {
      compiled = null;
      results = [];
      stale = false;
      summary.textContent = '';
      paint();
      return;
    }
    if ('error' in re) {
      compiled = null;
      results = [];
      stale = false;
      summary.textContent = re.error;
      summary.classList.add('is-error');
      paint();
      return;
    }
    const files = await opts.files();
    if (my !== seq) return;
    let left = MAX_HITS;
    const out: typeof results = [];
    for (const file of files) {
      if (left <= 0) break;
      const hits = findAll(file.text, re, left);
      if (hits.length) {
        out.push({ file, hits });
        left -= hits.length;
      }
    }
    compiled = re;
    results = out;
    stale = false;
    disarm();
    paint();
  };
  let timer = 0;
  query.addEventListener('input', () => {
    note = '';
    stale = true;
    disarm();
    clearTimeout(timer);
    timer = window.setTimeout(() => void run(), 180);
  });
  query.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      const first = results[0];
      if (first) opts.open(first.file.key, first.hits[0].start, first.hits[0].end);
    }
  });
  twist.addEventListener('click', () => {
    row2.hidden = !row2.hidden;
    disarm();
    twist.setAttribute('aria-expanded', String(!row2.hidden));
    paint();
    (row2.hidden ? query : repl).focus();
  });

  const replaceKeys = async (only: string[] | null) => {
    if (!compiled || stale) return;
    const re = compiled;
    // As asked for: typing on while it works changes nothing of it.
    const by = repl.value;
    const { regex } = q();
    let n = 0;
    const undos: (() => Promise<boolean>)[] = [];
    for (const r of results) {
      if (only && !only.includes(r.file.key)) continue;
      const done = await opts.replaceIn(r.file.key, new RegExp(re.source, re.flags), by, regex);
      if (!done) continue;
      n += done.count;
      undos.push(done.undo);
    }
    const files = undos.length;
    note = `Replaced ${n} in ${files} ${files === 1 ? 'file' : 'files'}`;
    opts.replaced?.(n, files, async () => {
      let kept = 0;
      for (const undo of undos.reverse()) if (!(await undo().catch(() => false))) kept++;
      note = '';
      await run();
      return kept;
    });
    await run();
  };
  // Replace all asks once more, in the button itself.
  repl.addEventListener('input', disarm);
  replAll.addEventListener('click', () => {
    if (!compiled || stale || !results.length) return;
    if (!armed) {
      const total = results.reduce((n, r) => n + r.hits.length, 0);
      replAll.textContent = `Replace ${total}${total >= MAX_HITS ? '+' : ''} in ${results.length} ${results.length === 1 ? 'file' : 'files'}?`;
      replAll.classList.add('is-armed');
      armed = window.setTimeout(disarm, 3500);
      return;
    }
    disarm();
    void replaceKeys(null);
  });

  paintFoot();
  return {
    el,
    /** Puts the cursor in the search box (with `text` in it, when given). */
    focus(text?: string) {
      if (text && !text.includes('\n')) {
        query.value = text;
        void run();
      }
      query.focus();
      query.select();
    },
    /** Searches again (the files changed). */
    refresh: () => (compiled || query.value ? void run() : paintFoot()),
  };
}
