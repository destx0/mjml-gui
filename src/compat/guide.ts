/**
 * Email support guide: search every HTML / CSS feature caniemail tracks,
 * filter by what breaks in Outlook, Gmail, Yahoo…, read the verdict for
 * your clients, the per-client support grid, notes and what to use instead.
 * "This email" lists what the current email uses that may break.
 */
import type { Editor } from 'grapesjs';
import { cmdGetMjml } from '../commands';
import { uiIcon } from '../icons';
import { getWebFonts } from '../webFonts';
import {
  CompatFeature,
  KEY_FAMILIES,
  SupportCode,
  TIERS,
  Tier,
  alternativeFor,
  allSupport,
  breaksIn,
  caniemailUrl,
  compatData,
  compressClients,
  estimatedSupport,
  familyName,
  loadCompat,
  platformName,
  searchFeatures,
  targetsFor,
  tierInfo,
  verdict,
} from './data';
import { CompatIssue, IssueGroup, diagnose, groupIssues } from './diagnose';
import { compatSettings, onCompatSettings, toggleCompatFamily } from './settings';
import { TIER_COLOR, ensureCompatStyles, familyChips, h, segmented, tierBadge } from './ui';

type Category = 'all' | 'css' | 'html' | 'image' | 'others';

const CATEGORIES: [Category, string][] = [
  ['all', 'All'],
  ['css', 'CSS'],
  ['html', 'HTML'],
  ['image', 'Images'],
  ['others', 'Other'],
];

const CODE_LABEL: Record<SupportCode, string> = { y: 'Supported', a: 'Partly supported', n: 'Not supported', u: 'Unknown' };
const CODE_COLOR: Record<SupportCode, string> = { y: TIER_COLOR.safe, a: TIER_COLOR.progressive, n: TIER_COLOR.avoid, u: TIER_COLOR.unknown };

const CSS = `
.mjc-guide { position: fixed; inset: 0; z-index: 900; display: grid; grid-template-rows: auto auto 1fr auto; background: var(--mj-bg, #232429); color: var(--mj-fg);
  font: 12.5px/18px var(--mj-font, sans-serif); }
.mjc-g-head { display: flex; align-items: center; gap: 12px; padding: 10px 16px; border-bottom: 1px solid var(--mj-line, rgba(255,255,255,.08)); }
.mjc-g-title { font-weight: 650; font-size: 14px; white-space: nowrap; }
.mjc-g-search { position: relative; flex: 1; max-width: 520px; }
.mjc-g-search svg { position: absolute; left: 9px; top: 8px; width: 15px; height: 15px; color: var(--mj-fg-3); pointer-events: none; }
.mjc-g-search input { width: 100%; height: 31px; padding: 0 10px 0 31px; border: 1px solid var(--mj-line-2, rgba(255,255,255,.12)); border-radius: 7px; box-sizing: border-box;
  background: var(--mj-input, var(--mj-bg-2)); color: var(--mj-fg); font: inherit; }
.mjc-g-search input:focus { outline: 2px solid var(--mj-accent); outline-offset: -1px; border-color: transparent; }
.mjc-g-close { margin-left: auto; display: inline-flex; width: 30px; height: 30px; align-items: center; justify-content: center; border: 0; border-radius: 6px; background: none; color: var(--mj-fg-2); cursor: pointer; }
.mjc-g-close:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mjc-g-close svg { width: 17px; height: 17px; }
.mjc-g-filters { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 18px; padding: 8px 16px; border-bottom: 1px solid var(--mj-line, rgba(255,255,255,.08)); }
.mjc-g-group { display: flex; align-items: center; gap: 8px; }
.mjc-g-label { color: var(--mj-fg-3); font-size: 11px; font-weight: 600; white-space: nowrap; }
.mjc-g-main { display: grid; grid-template-columns: minmax(280px, 380px) 1fr; min-height: 0; }
.mjc-g-list { display: flex; flex-direction: column; min-height: 0; border-right: 1px solid var(--mj-line, rgba(255,255,255,.08)); }
.mjc-g-count { padding: 8px 16px 6px; color: var(--mj-fg-3); font-size: 11px; }
.mjc-g-rows { flex: 1; overflow: auto; padding: 0 8px 12px; }
.mjc-g-row { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 8px; width: 100%; min-height: 34px; padding: 4px 8px; border: 0; border-radius: 6px;
  background: none; color: var(--mj-fg-2); font: inherit; text-align: left; cursor: pointer; }
.mjc-g-row:hover { background: var(--mj-hover); color: var(--mj-fg); }
.mjc-g-row.is-active { background: var(--mj-active, var(--mj-hover)); color: var(--mj-fg); }
.mjc-g-row-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mjc-g-row-sub { display: block; color: var(--mj-fg-3); font-size: 11px; line-height: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mjc-g-row-sev { display: inline-flex; align-items: center; gap: 6px; }
.mjc-g-row-sev svg { width: 13px; height: 13px; flex: none; }
.mjc-g-row-sev[data-sev="error"] svg { color: var(--mj-danger); }
.mjc-g-row-sev[data-sev="warning"] svg { color: var(--mj-warn); }
.mjc-g-row-sev[data-sev="hint"] svg { color: var(--mj-fg-3); }
.mjc-g-detail { overflow: auto; padding: 18px 28px 32px; min-width: 0; }
.mjc-g-detail > * { max-width: 860px; }
.mjc-g-empty { padding: 24px 16px; color: var(--mj-fg-3); }
.mjc-g-h { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 0 0 4px; font-size: 18px; font-weight: 650; line-height: 24px; }
.mjc-g-meta { margin: 0 0 14px; color: var(--mj-fg-3); font-size: 11.5px; }
.mjc-g-bar { display: flex; height: 6px; margin: 6px 0 0; border-radius: 3px; overflow: hidden; max-width: 320px; background: var(--mj-bg-2); }
.mjc-g-bar span { display: block; height: 100%; }
.mjc-g-verdict { margin: 0 0 16px; padding: 12px 14px; border-radius: 8px; background: var(--mj-bg-2); }
.mjc-g-verdict p { margin: 4px 0 0; color: var(--mj-fg-2); }
.mjc-g-verdict b { color: var(--mj-fg); font-weight: 600; }
.mjc-g-sec { margin: 18px 0 8px; color: var(--mj-fg-3); font-size: 11px; font-weight: 650; letter-spacing: .02em; text-transform: uppercase; }
.mjc-g-desc { margin: 0 0 8px; color: var(--mj-fg-2); }
.mjc-g-grid { display: grid; grid-template-columns: minmax(110px, 150px) 1fr; gap: 1px 12px; }
.mjc-g-fam { padding: 6px 0; color: var(--mj-fg-2); font-weight: 500; }
.mjc-g-fam.is-target { color: var(--mj-fg); }
.mjc-g-fam small { display: block; color: var(--mj-fg-3); font-weight: 400; font-size: 10.5px; line-height: 12px; }
.mjc-g-plats { display: flex; flex-wrap: wrap; gap: 4px; padding: 4px 0; border-bottom: 1px solid var(--mj-line, rgba(255,255,255,.06)); }
.mjc-g-fam { border-bottom: 1px solid var(--mj-line, rgba(255,255,255,.06)); }
.mjc-g-plat { display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 8px; border-radius: 5px; font-size: 11px; white-space: nowrap;
  color: var(--mj-fg); background: color-mix(in srgb, var(--mjc-c) 18%, transparent); }
.mjc-g-plat::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--mjc-c); }
.mjc-g-plat sup { color: var(--mj-fg-2); font-size: 9.5px; }
.mjc-g-notes { margin: 0; padding: 0 0 0 18px; color: var(--mj-fg-2); }
.mjc-g-notes li { margin: 0 0 4px; }
.mjc-g-links a, .mjc-g-foot a { color: var(--mj-accent); text-decoration: none; }
.mjc-g-links a:hover, .mjc-g-foot a:hover { text-decoration: underline; }
.mjc-g-links { margin: 0; padding: 0 0 0 18px; }
.mjc-g-found { display: grid; gap: 4px; }
.mjc-g-found code { display: block; padding: 5px 8px; border-radius: 5px; background: var(--mj-bg-2); color: var(--mj-fg-2); font: 11.5px/16px var(--mj-mono, monospace); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mjc-g-sum { margin: 0 0 14px; color: var(--mj-fg-2); }
.mjc-g-foot { padding: 7px 16px; border-top: 1px solid var(--mj-line, rgba(255,255,255,.08)); color: var(--mj-fg-3); font-size: 11px; }
.mjc-g-back, .mjc-g-filter-btn { display: none; }
.mjc-g-detail code, .mjc-g-row-sub code { padding: 0 3px; border-radius: 3px; background: var(--mj-bg-2); font: 0.95em var(--mj-mono, monospace); }
.mjc-g-filter-btn.is-on { color: var(--mj-accent); }
@media (max-width: 760px) {
  .mjc-g-head { flex-wrap: wrap; gap: 8px; }
  .mjc-g-title { display: none; }
  .mjc-g-search { order: 3; flex-basis: 100%; max-width: none; }
  .mjc-g-main { grid-template-columns: 1fr; }
  .mjc-g-list { border-right: 0; }
  .mjc-guide.has-detail .mjc-g-list, .mjc-guide:not(.has-detail) .mjc-g-detail { display: none; }
  .mjc-g-detail { padding: 12px 16px 24px; }
  .mjc-g-back { display: inline-flex; margin: 0 0 10px; }
  .mjc-g-filter-btn { display: inline-flex; }
  .mjc-g-filter-btn + .mjc-g-close { margin-left: 0; }
  .mjc-guide:not(.show-filters) .mjc-g-filters { display: none; }
  .mjc-g-grid { grid-template-columns: 1fr; }
  .mjc-g-fam { border-bottom: 0; padding-bottom: 0; }
}
`;

function ensureGuideStyles() {
  ensureCompatStyles();
  if (document.head.querySelector('style[data-mjml-compat-guide]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-mjml-compat-guide', '');
  style.textContent = CSS;
  document.head.appendChild(style);
}

/** Text with `code` spans. */
function rich<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text: string) {
  const el = h(tag, className);
  text.split(/`([^`]+)`/).forEach((part, i) => el.appendChild(i % 2 ? h('code', '', part) : document.createTextNode(part)));
  return el;
}

const sortKey = (f: CompatFeature) => f.title.replace(/^[<@:]+/, '').toLowerCase();

export interface GuideOptions {
  slug?: string;
  tab?: 'features' | 'email';
  query?: string;
}

/** Remembered while the page lives. */
const memory: { query: string; category: Category; tiers: Tier[]; breaks: string[]; tab: 'features' | 'email' } = {
  query: '',
  category: 'all',
  tiers: [],
  breaks: [],
  tab: 'features',
};

let closeOpen: (() => void) | null = null;

/** Features of the current email that may break, for the "This email" tab and export checks. */
export function emailIssues(editor: Editor): CompatIssue[] {
  if (!compatData()) return [];
  let mjml = '';
  try {
    mjml = String(editor.Commands.run(cmdGetMjml) || '');
  } catch {
    return [];
  }
  return diagnose(mjml, { families: compatSettings().families, webFonts: getWebFonts(editor).map((f) => f.family) });
}

export function openCompatGuide(editor: Editor, opts: GuideOptions = {}) {
  closeOpen?.();
  ensureGuideStyles();
  const state = { ...memory, query: opts.query ?? memory.query, tab: opts.tab ?? (opts.slug ? 'features' : memory.tab), slug: opts.slug || '' };

  const root = h('div', 'mjc-guide');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Email support guide');

  // Header
  const head = h('div', 'mjc-g-head');
  const title = h('div', 'mjc-g-title', 'Email support');
  const tabsHost = h('div');
  const search = h('div', 'mjc-g-search');
  search.innerHTML = uiIcon('search');
  const input = h('input');
  input.type = 'search';
  input.placeholder = 'Search a property, tag or unit: gap, <video>, rem, :hover…';
  input.setAttribute('aria-label', 'Search features');
  input.value = state.query;
  search.appendChild(input);
  const closeBtn = h('button', 'mjc-g-close');
  closeBtn.type = 'button';
  closeBtn.title = 'Close (Esc)';
  closeBtn.setAttribute('aria-label', 'Close');
  closeBtn.innerHTML = uiIcon('close');
  // Narrow screens: filters fold behind a button.
  const filterBtn = h('button', 'mjc-g-close mjc-g-filter-btn');
  filterBtn.type = 'button';
  filterBtn.title = 'Filters';
  filterBtn.setAttribute('aria-label', 'Filters');
  filterBtn.innerHTML = uiIcon('style');
  filterBtn.addEventListener('click', () => filterBtn.classList.toggle('is-on', root.classList.toggle('show-filters')));
  head.append(title, tabsHost, search, filterBtn, closeBtn);

  // Filters
  const filters = h('div', 'mjc-g-filters');
  const group = (label: string, tip: string, ...els: HTMLElement[]) => {
    const g = h('div', 'mjc-g-group');
    const l = h('span', 'mjc-g-label', label);
    l.title = tip;
    g.append(l, ...els);
    return g;
  };
  const clientChips = familyChips((fam) => compatSettings().families.includes(fam), toggleCompatFamily);
  const breaksChips = familyChips(
    (fam) => state.breaks.includes(fam),
    (fam) => {
      state.breaks = state.breaks.includes(fam) ? state.breaks.filter((f) => f !== fam) : [...state.breaks, fam];
      renderList();
    },
  );
  const tierChips = h('div', 'mjc-chips');
  const paintTierChips = () => {
    tierChips.textContent = '';
    TIERS.filter((t) => t.key !== 'unknown').forEach((t) => {
      const on = state.tiers.includes(t.key);
      const chip = h('button', `mjc-chip${on ? ' is-on' : ''}`, t.short);
      chip.type = 'button';
      chip.title = t.description;
      chip.setAttribute('aria-pressed', String(on));
      chip.addEventListener('click', () => {
        state.tiers = on ? state.tiers.filter((k) => k !== t.key) : [...state.tiers, t.key];
        paintTierChips();
        renderList();
      });
      tierChips.appendChild(chip);
    });
  };
  paintTierChips();
  const catSeg = segmented(CATEGORIES, () => state.category, (c) => ((state.category = c), renderList()));
  filters.append(
    group('Your clients', 'Verdicts (Safe, Avoid…) and the code markers count only these inboxes.', clientChips),
    group('Breaks in', 'Show only features that fail in one of these.', breaksChips),
    group('Verdict', 'Show only these verdicts.', tierChips),
    group('Type', '', catSeg),
  );

  const main = h('div', 'mjc-g-main');
  const listCol = h('div', 'mjc-g-list');
  const count = h('div', 'mjc-g-count');
  const rows = h('div', 'mjc-g-rows');
  rows.setAttribute('role', 'listbox');
  listCol.append(count, rows);
  const detail = h('div', 'mjc-g-detail');
  detail.setAttribute('aria-live', 'polite');
  main.append(listCol, detail);

  const foot = h('div', 'mjc-g-foot');
  root.append(head, filters, main, foot);
  document.body.appendChild(root);
  input.focus();

  let shown: CompatFeature[] = [];
  let emailGroups: IssueGroup[] = [];

  const paintTabs = () => {
    tabsHost.textContent = '';
    const n = emailGroups.filter((g) => g.severity !== 'hint').length;
    tabsHost.appendChild(
      segmented<'features' | 'email'>(
        [
          ['features', 'All features'],
          ['email', `This email${compatData() ? ` (${n})` : ''}`, 'What this email uses that may break in your clients'],
        ],
        () => state.tab,
        (tab) => {
          state.tab = tab;
          state.slug = '';
          renderList();
        },
      ),
    );
  };

  const matches = (f: CompatFeature) => {
    if (state.category !== 'all' && f.category !== state.category) return false;
    const targets = targetsFor(compatSettings().families);
    if (state.tiers.length && !state.tiers.includes(verdict(f, targets).tier)) return false;
    if (state.breaks.length && !state.breaks.some((fam) => breaksIn(f, fam, targetsFor([fam])))) return false;
    return true;
  };

  function renderList() {
    Object.assign(memory, { query: state.query, category: state.category, tiers: state.tiers, breaks: state.breaks, tab: state.tab });
    const data = compatData();
    if (!data) return;
    emailGroups = groupIssues(emailIssues(editor));
    paintTabs();
    rows.textContent = '';
    const targets = targetsFor(compatSettings().families);
    if (state.tab === 'email') {
      const q = state.query.trim();
      const pool = q ? new Set(searchFeatures(q).map((f) => f.slug)) : null;
      const groups = emailGroups.filter((g) => (!pool || pool.has(g.feature.slug)) && matches(g.feature));
      shown = groups.map((g) => g.feature);
      const errors = groups.filter((g) => g.severity === 'error').length;
      const warnings = groups.filter((g) => g.severity === 'warning').length;
      count.textContent = groups.length ? `${errors} to avoid · ${warnings} need a fallback · ${groups.length - errors - warnings} to check` : 'Nothing in this email breaks in your clients.';
      groups.forEach((g) => rows.appendChild(row(g.feature, g)));
    } else {
      const base = state.query.trim() ? searchFeatures(state.query) : data.features.slice().sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
      shown = base.filter(matches);
      count.textContent = `${shown.length} of ${data.features.length} features`;
      shown.slice(0, 400).forEach((f) => rows.appendChild(row(f)));
    }
    if (!shown.length) rows.appendChild(h('div', 'mjc-g-empty', state.tab === 'email' ? '' : 'No feature matches. Try fewer filters or another word.'));
    const keep = shown.find((f) => f.slug === state.slug);
    renderDetail(keep || (window.innerWidth > 760 ? shown[0] : undefined), targets);
    void targets;
  }

  function row(f: CompatFeature, g?: IssueGroup) {
    const b = h('button', `mjc-g-row${f.slug === state.slug ? ' is-active' : ''}`);
    b.type = 'button';
    b.setAttribute('role', 'option');
    b.dataset.slug = f.slug;
    const left = h('span', 'mjc-g-row-name');
    if (g) {
      const sev = h('span', 'mjc-g-row-sev');
      sev.dataset.sev = g.severity;
      sev.innerHTML = uiIcon(g.severity === 'hint' ? 'info' : 'alert');
      sev.appendChild(h('span', '', f.title + (g.hits.length > 1 ? ` ×${g.hits.length}` : '')));
      left.appendChild(sev);
    } else left.textContent = f.title;
    left.appendChild(h('span', 'mjc-g-row-sub', (f.description || f.category.toUpperCase()).replace(/`/g, '')));
    const v = verdict(f, targetsFor(compatSettings().families));
    b.append(left, tierBadge(v.tier));
    b.addEventListener('click', () => {
      state.slug = f.slug;
      rows.querySelectorAll('.is-active').forEach((el) => el.classList.remove('is-active'));
      b.classList.add('is-active');
      renderDetail(f);
      root.classList.add('has-detail');
    });
    return b;
  }

  function renderDetail(f: CompatFeature | undefined, targets = targetsFor(compatSettings().families)) {
    detail.textContent = '';
    detail.scrollTop = 0;
    if (!f) {
      root.classList.remove('has-detail');
      return;
    }
    state.slug = f.slug;
    const back = h('button', 'mjc-link mjc-g-back');
    back.type = 'button';
    back.innerHTML = `${uiIcon('undo')}<span>All results</span>`;
    back.addEventListener('click', () => root.classList.remove('has-detail'));
    detail.appendChild(back);

    const v = verdict(f, targets);
    const est = estimatedSupport(f);
    const hd = h('div', 'mjc-g-h', f.title);
    hd.appendChild(tierBadge(v.tier, false));
    const meta = h('div', 'mjc-g-meta', `${f.category === 'others' ? 'Other' : f.category.toUpperCase()}${f.tested ? ` · tested ${f.tested}` : ''} · ${est.y}% supported, ${est.a}% partly, ${est.n}% not, across all tested clients`);
    const bar = h('div', 'mjc-g-bar');
    (['y', 'a', 'n', 'u'] as SupportCode[]).forEach((c) => {
      const pct = est[c];
      if (!pct) return;
      const s = h('span');
      s.style.width = `${pct}%`;
      s.style.background = CODE_COLOR[c];
      s.title = `${CODE_LABEL[c]}: ${pct}%`;
      bar.appendChild(s);
    });
    meta.appendChild(bar);
    detail.append(hd, meta);

    const box = h('div', 'mjc-g-verdict');
    box.appendChild(h('div', '', tierInfo(v.tier).description));
    const clients = compatSettings().families.map(familyName).join(', ');
    v.no.length && box.appendChild(para('Not supported in', compressClients(v.no, targets)));
    v.partial.length && box.appendChild(para('Partly in', compressClients(v.partial, targets)));
    !v.no.length && !v.partial.length && v.yes.length && box.appendChild(para('Works in', `${clients}`));
    const alt = v.tier !== 'safe' && v.tier !== 'partial' ? alternativeFor(f.slug) : undefined;
    alt && box.appendChild(para('Use instead', alt));
    detail.appendChild(box);

    f.description && detail.appendChild(rich('p', 'mjc-g-desc', f.description));

    // In this email
    const group = emailGroups.find((g) => g.feature.slug === f.slug);
    if (group) {
      detail.appendChild(h('div', 'mjc-g-sec', `In this email (${group.hits.length})`));
      const found = h('div', 'mjc-g-found');
      group.hits.slice(0, 6).forEach((i) => found.appendChild(h('code', '', i.hit.evidence)));
      detail.appendChild(found);
    }

    // Support grid
    detail.appendChild(h('div', 'mjc-g-sec', 'Support by client'));
    const grid = h('div', 'mjc-g-grid');
    const byFam = new Map<string, ReturnType<typeof allSupport>>();
    allSupport(f).forEach((s) => byFam.set(s.family, [...(byFam.get(s.family) || []), s]));
    const fams = Array.from(byFam.keys()).sort((a, b) => {
      const ka = KEY_FAMILIES.indexOf(a);
      const kb = KEY_FAMILIES.indexOf(b);
      return (ka < 0 ? 99 : ka) - (kb < 0 ? 99 : kb) || familyName(a).localeCompare(familyName(b));
    });
    const chosen = new Set(compatSettings().families);
    fams.forEach((fam) => {
      const name = h('div', `mjc-g-fam${chosen.has(fam) ? ' is-target' : ''}`, compatData()?.families[fam]?.name || familyName(fam));
      chosen.has(fam) && name.appendChild(h('small', '', 'your client'));
      const plats = h('div', 'mjc-g-plats');
      byFam.get(fam)!.forEach((s) => {
        const chip = h('span', 'mjc-g-plat', platformName(s.platform));
        chip.style.setProperty('--mjc-c', CODE_COLOR[s.code]);
        s.notes.length && chip.appendChild(h('sup', '', s.notes.map((n) => `#${n}`).join(' ')));
        chip.title = `${CODE_LABEL[s.code]} (tested ${s.version})${s.was ? `\nBefore: ${CODE_LABEL[s.was.code].toLowerCase()} (${s.was.version})` : ''}${s.notes.map((n) => `\n#${n} ${f.notesByNum?.[n] || ''}`).join('')}`;
        plats.appendChild(chip);
      });
      grid.append(name, plats);
    });
    detail.appendChild(grid);

    const nums = Object.keys(f.notesByNum || {});
    if (f.notes || nums.length) {
      detail.appendChild(h('div', 'mjc-g-sec', 'Notes'));
      f.notes && detail.appendChild(rich('p', 'mjc-g-desc', f.notes));
      if (nums.length) {
        const ol = h('ol', 'mjc-g-notes');
        nums.sort((a, b) => +a - +b).forEach((n) => {
          const li = rich('li', '', f.notesByNum![n]);
          li.value = +n;
          ol.appendChild(li);
        });
        detail.appendChild(ol);
      }
    }

    detail.appendChild(h('div', 'mjc-g-sec', 'Links'));
    const links = h('ul', 'mjc-g-links');
    const link = (label: string, href: string) => {
      const li = h('li');
      const a = h('a', '', label);
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      li.appendChild(a);
      links.appendChild(li);
    };
    link(`${f.title} on caniemail.com`, caniemailUrl(f.slug));
    Object.keys(f.links || {}).forEach((label) => /^https?:/.test(f.links![label]) && link(label, f.links![label]));
    detail.appendChild(links);
  }

  function para(label: string, text: string) {
    const p = h('p');
    p.append(h('b', '', `${label}: `), document.createTextNode(text));
    return p;
  }

  // Events
  let inputTimer: any = null;
  input.addEventListener('input', () => {
    clearTimeout(inputTimer);
    inputTimer = setTimeout(() => {
      state.query = input.value;
      state.slug = '';
      rows.scrollTop = 0;
      renderList();
    }, 120);
  });
  const move = (dir: number) => {
    const all = Array.from(rows.querySelectorAll<HTMLButtonElement>('.mjc-g-row'));
    if (!all.length) return;
    const i = all.findIndex((b) => b.classList.contains('is-active'));
    const next = all[Math.max(0, Math.min(all.length - 1, i + dir))];
    next.click();
    next.scrollIntoView?.({ block: 'nearest' });
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (root.classList.contains('has-detail') && window.innerWidth <= 760) root.classList.remove('has-detail');
      else close();
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (e.target === input || rows.contains(e.target as Node))) {
      e.preventDefault();
      move(e.key === 'ArrowDown' ? 1 : -1);
      e.target === input || (rows.querySelector('.is-active') as HTMLElement)?.focus();
    }
  };
  document.addEventListener('keydown', onKey, true);
  closeBtn.addEventListener('click', () => close());
  const offSettings = onCompatSettings(() => {
    clientChips.repaint();
    renderList();
  });

  function close() {
    document.removeEventListener('keydown', onKey, true);
    offSettings();
    root.remove();
    closeOpen = null;
  }
  closeOpen = close;

  rows.appendChild(h('div', 'mjc-g-empty', 'Loading support data…'));
  loadCompat()
    .then((data) => {
      if (!root.isConnected) return;
      foot.innerHTML = '';
      foot.append('Data: ');
      const a = h('a', '', 'Can I email');
      a.href = 'https://www.caniemail.com';
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      foot.append(a, ` by Rémi Parmentier and contributors (MIT), ${data.features.length} features, built ${String(data.built).slice(0, 10)}.`);
      renderList();
      state.slug && (rows.querySelector('.is-active') as HTMLElement | null)?.scrollIntoView?.({ block: 'center' });
      state.slug && root.classList.add('has-detail');
    })
    .catch(() => {
      rows.textContent = '';
      rows.appendChild(h('div', 'mjc-g-empty', 'Could not load the support data. Check the connection and try again.'));
    });
  return close;
}
