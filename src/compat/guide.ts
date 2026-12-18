/**
 * Compatibility: search every HTML / CSS feature caniemail tracks, filter by
 * what fails in Outlook, Gmail, Yahoo…, and read the verdict for your
 * inboxes, the support per client, notes and what to use instead. "This
 * email" lists what the current email uses that may break.
 *
 * Type-only page: each platform is a word with its mark. Fails are red and
 * struck through, partly is amber with the catch right under it, works is
 * dim. The list shows one lettered mark per inbox (A G O Y S).
 */
import { templateSource } from '../mah/editor';
import type { Editor } from 'grapesjs';
import { uiIcon } from '../icons';
import { getWebFonts } from '../webFonts';
import {
  CompatFeature,
  KEY_FAMILIES,
  SupportCode,
  SupportEntry,
  TIERS,
  Tier,
  alternativeFor,
  allSupport,
  breaksIn,
  caniemailUrl,
  compatData,
  familyName,
  loadCompat,
  noteText,
  platformName,
  searchFeatures,
  targetsFor,
  verdict,
} from './data';
import { CompatIssue, IssueGroup, diagnose, groupIssues } from './diagnose';
import { compatSettings, onCompatSettings } from './settings';
import { isMahActive } from '../mah/editor/state';
import { CODE_COLOR, CODE_LABEL, COMPAT_NAME, clientChecks, ensureCompatStyles, familyMarks, h, mark, segmented, tierMark } from './ui';

type Category = 'all' | 'css' | 'html' | 'image' | 'others';

const CATEGORY_LABEL: Record<Category, string> = { all: 'Any type', css: 'CSS', html: 'HTML', image: 'Images', others: 'Other' };
/** Fails first, then partly, works, untested; within each, web before apps before desktop. */
const CODE_ORDER: Record<SupportCode, number> = { n: 0, a: 1, y: 2, u: 3 };
const PLATFORM_ORDER = ['desktop-webmail', 'webmail', 'mobile-webmail', 'outlook-com', 'ios', 'android', 'macos', 'windows', 'windows-mail', 'desktop-app'];
const platRank = (p: string) => (PLATFORM_ORDER.indexOf(p) + 1 || 99);
const bySupport = (a: SupportEntry, b: SupportEntry) => CODE_ORDER[a.code] - CODE_ORDER[b.code] || platRank(a.platform) - platRank(b.platform);

const CSS = `
.mjc-guide { position: fixed; inset: 0; z-index: 900; display: grid; grid-template-rows: auto 1fr; background: var(--mj-bg, #232429); color: var(--mj-fg);
  font: 12.5px/19px var(--mj-font, sans-serif); }
.mjc-guide *, .mjc-guide *::before, .mjc-guide *::after { box-sizing: border-box; }
.mjc-guide ::selection { background: var(--mj-accent-soft-2, rgba(131,192,146,.3)); }

.mjc-g-head { display: grid; grid-template-columns: 1fr minmax(0, 560px) 1fr; align-items: center; gap: 16px; height: 56px; padding: 0 12px 0 20px;
  border-bottom: 1px solid var(--mj-line, rgba(255,255,255,.08)); }
.mjc-g-title { font-size: 13px; font-weight: 600; white-space: nowrap; }
.mjc-g-search { position: relative; }
.mjc-g-search svg { position: absolute; left: 11px; top: 50%; width: 15px; height: 15px; margin-top: -7.5px; color: var(--mj-fg-3); pointer-events: none; }
.mjc-g-search input { width: 100%; height: 34px; padding: 0 12px 0 34px; border: 0; border-radius: 8px; background: var(--mj-bg-2); color: var(--mj-fg); font: inherit; }
.mjc-g-search input::placeholder { color: var(--mj-fg-3); }
.mjc-g-search input:focus { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.mjc-g-end { display: flex; align-items: center; justify-content: flex-end; gap: 4px; }
.mjc-g-btn { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 10px; border: 0; border-radius: 6px; background: none;
  color: var(--mj-fg-2); font: inherit; font-size: 12px; cursor: pointer; white-space: nowrap; }
.mjc-g-btn:hover, .mjc-g-btn[aria-expanded="true"] { background: var(--mj-hover); color: var(--mj-fg); }
.mjc-g-btn svg { width: 16px; height: 16px; }
.mjc-g-icon { width: 30px; padding: 0; justify-content: center; }
.mjc-g-btn:focus-visible, .mjc-g-row:focus-visible, .mjc-g-chip:focus-visible { outline: 2px solid var(--mj-accent); outline-offset: -2px; }
.mjc-g-clients { position: absolute; z-index: 2; top: 50px; right: 52px; width: 250px; padding: 12px 14px; border-radius: 10px; background: var(--mj-bg);
  box-shadow: 0 0 0 1px var(--mj-line-2, rgba(255,255,255,.1)), 0 12px 32px rgba(0,0,0,.35); }
.mjc-g-clients p { margin: 0 0 8px; color: var(--mj-fg-3); font-size: 11.5px; line-height: 16px; }
.mjc-g-clients .mjc-check { flex-direction: column; }

.mjc-g-main { display: grid; grid-template-columns: minmax(300px, 340px) 1fr; min-height: 0; }
.mjc-g-side { display: flex; flex-direction: column; min-height: 0; border-right: 1px solid var(--mj-line, rgba(255,255,255,.08)); }
.mjc-g-tools { display: grid; gap: 8px; padding: 12px 12px 8px; }
.mjc-g-tools .mjc-seg { display: flex; }
.mjc-g-tools .mjc-seg button { flex: 1; height: 26px; font-size: 11.5px; }
.mjc-g-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.mjc-g-chip { display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 9px; border: 0; border-radius: 12px; background: var(--mj-bg-2);
  color: var(--mj-fg-2); font: 500 11px var(--mj-font, sans-serif); cursor: pointer; white-space: nowrap; }
.mjc-g-chip:hover { color: var(--mj-fg); }
.mjc-g-chip svg { width: 11px; height: 11px; }
.mjc-g-chip.is-on { background: color-mix(in srgb, var(--mj-danger, #e67e80) 16%, transparent); color: var(--mj-danger, #e67e80); }
select.mjc-g-chip { appearance: none; padding-right: 22px;
  background: var(--mj-bg-2) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23888' stroke-width='2' stroke-linecap='round'%3E%3Cpath d='m7 10 5 5 5-5'/%3E%3C/svg%3E") no-repeat right 6px center / 12px; }
select.mjc-g-chip.is-set { background-color: var(--mj-active, var(--mj-bg-3)); color: var(--mj-fg); }
.mjc-g-count { display: flex; align-items: center; justify-content: space-between; padding: 2px 16px 6px; color: var(--mj-fg-3); font-size: 11px; font-variant-numeric: tabular-nums; }
.mjc-g-rows { flex: 1; overflow: auto; padding: 0 6px 16px; scrollbar-width: thin; scrollbar-color: var(--mj-line-2, #444) transparent; }
.mjc-g-row { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 12px; width: 100%; padding: 7px 10px; border: 0; border-radius: 6px;
  background: none; color: var(--mj-fg); font: inherit; text-align: left; cursor: pointer; }
.mjc-g-row:hover { background: var(--mj-hover); }
.mjc-g-row.is-active { background: var(--mj-active, var(--mj-hover)); }
.mjc-g-row-text { min-width: 0; }
.mjc-g-row-name, .mjc-g-row-sub { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mjc-g-row-sub { color: var(--mj-fg-3); font-size: 11.5px; line-height: 16px; }
.mjc-g-row-n { color: var(--mj-fg-3); font-variant-numeric: tabular-nums; }
.mjc-g-empty { padding: 20px 16px; color: var(--mj-fg-3); }

.mjc-g-detail { overflow: auto; min-width: 0; padding: 28px 44px 64px; scrollbar-width: thin; scrollbar-color: var(--mj-line-2, #444) transparent; }
.mjc-g-page { max-width: 760px; }
.mjc-g-h1 { margin: 0; font-size: 22px; line-height: 28px; font-weight: 600; letter-spacing: -.015em; text-wrap: balance; }
.mjc-g-meta { margin: 2px 0 0; color: var(--mj-fg-3); }
.mjc-g-desc { margin: 6px 0 0; color: var(--mj-fg-2); max-width: 68ch; }
.mjc-g-sum { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin: 18px 0 0; padding: 12px 0;
  border-top: 1px solid var(--mj-line, rgba(255,255,255,.06)); border-bottom: 1px solid var(--mj-line, rgba(255,255,255,.06)); }
.mjc-g-sum .mjc-tier { gap: 6px; font-size: 13.5px; font-weight: 600; cursor: default; }
.mjc-g-sum .mjc-tier .mjc-mark { width: 14px; height: 14px; }
.mjc-g-bar { flex: 1; display: flex; gap: 2px; min-width: 80px; height: 4px; }
.mjc-g-bar i { flex: 1; border-radius: 2px; }
.mjc-g-tally { display: flex; gap: 14px; color: var(--mj-fg-3); font-size: 11.5px; font-variant-numeric: tabular-nums; }
.mjc-g-tally span { display: inline-flex; align-items: center; gap: 4px; }
.mjc-g-tally b { font-weight: 600; }
.mjc-g-tally .mjc-mark { width: 12px; height: 12px; }
.mjc-g-instead { display: grid; grid-template-columns: max-content 1fr; gap: 16px; margin: 12px 0 0; color: var(--mj-fg); max-width: 76ch; }
.mjc-g-instead dt { color: var(--mj-fg-3); }
.mjc-g-instead dd { margin: 0; }
.mjc-g-sec { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: 32px 0 6px; font-size: 13px; font-weight: 600; }
.mjc-g-sec small { color: var(--mj-fg-3); font-size: 11.5px; font-weight: 400; }
.mjc-g-p { margin: 0 0 8px; color: var(--mj-fg-2); max-width: 68ch; }
.mjc-g-page code { padding: 1px 4px; border-radius: 4px; background: var(--mj-bg-2); font: .92em var(--mj-mono, monospace); }
.mjc-g-found { display: grid; gap: 4px; }
.mjc-g-found code { display: block; padding: 6px 10px; border-radius: 6px; color: var(--mj-fg-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mjc-g-tl { display: grid; grid-template-columns: minmax(120px, max-content) 1fr; column-gap: 28px; }
.mjc-g-fam { padding: 7px 0; color: var(--mj-fg); font-weight: 500; white-space: nowrap; }
.mjc-g-fam.is-other { color: var(--mj-fg-2); font-weight: 400; }
.mjc-g-ps { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 16px; padding: 7px 0; }
.mjc-g-t { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; cursor: default; }
.mjc-g-t sup { font-size: 10px; line-height: 0; }
.mjc-g-t.is-y { color: var(--mj-fg-3); }
.mjc-g-t.is-y .mjc-mark { color: var(--mj-success, #a7c080); opacity: .75; }
.mjc-g-t.is-a { color: var(--mj-warn, #dbbc7f); font-weight: 500; }
.mjc-g-t.is-n { color: var(--mj-danger, #e67e80); font-weight: 600; }
.mjc-g-t.is-n > span { text-decoration: line-through; text-decoration-thickness: 1.5px; text-decoration-color: color-mix(in srgb, var(--mj-danger, #e67e80) 60%, transparent); }
.mjc-g-t.is-u { color: var(--mj-fg-3); opacity: .7; }
.mjc-g-note { flex-basis: 100%; color: var(--mj-fg-3); font-size: 11.5px; line-height: 16px; }
.mjc-g-more { margin: 6px 0 0 -10px; }
.mjc-g-notes, .mjc-g-links { margin: 0; padding: 0 0 0 20px; color: var(--mj-fg-2); max-width: 68ch; }
.mjc-g-notes li, .mjc-g-links li { margin: 0 0 6px; }
.mjc-g-notes li::marker { color: var(--mj-fg-3); }
.mjc-g-page a { color: var(--mj-accent); text-decoration: none; }
.mjc-g-page a:hover { text-decoration: underline; text-underline-offset: 3px; }
.mjc-g-credit { margin: 36px 0 0; color: var(--mj-fg-3); font-size: 11.5px; }
.mjc-g-credit a { color: inherit; text-decoration: underline; text-underline-offset: 2px; }
.mjc-g-back { display: none; margin: 0 0 16px -10px; }

@media (max-width: 760px) {
  .mjc-g-head { grid-template-columns: 1fr auto; grid-template-rows: 48px auto; height: auto; padding: 0 8px 10px 16px; gap: 0 8px; }
  .mjc-g-search { grid-column: 1 / -1; grid-row: 2; }
  .mjc-g-main { grid-template-columns: 1fr; }
  .mjc-g-side { border-right: 0; }
  .mjc-guide.has-detail .mjc-g-side, .mjc-guide:not(.has-detail) .mjc-g-detail { display: none; }
  .mjc-g-detail { padding: 16px 16px 40px; }
  .mjc-g-back { display: inline-flex; }
  .mjc-g-tl { grid-template-columns: 1fr; }
  .mjc-g-fam { padding-bottom: 0; }
  .mjc-g-ps { padding-top: 2px; }
  .mjc-g-clients { right: 8px; }
}
@media (prefers-reduced-motion: no-preference) {
  .mjc-guide { animation: mjc-in .16s cubic-bezier(.2, .8, .2, 1); }
  @keyframes mjc-in { from { opacity: 0; transform: translateY(6px); } }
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

const sortKey = (f: CompatFeature) => f.title.replace(/^[<@:]+/, '').toLowerCase();

/** Text with `code` spans and [links](https://…); "Partial." lead-ins dropped (the mark says it). */
function rich<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text: string) {
  const el = h(tag, className);
  text.split(/`([^`]+)`/).forEach((part, i) => {
    if (i % 2) return el.appendChild(h('code', '', part));
    part.split(/\[([^\]]+)\]\((https?:[^)\s]+)\)/).forEach((bit, j, all) => {
      if (j % 3 === 1) el.appendChild(link(bit, all[j + 1]));
      else if (j % 3 === 0 && bit) el.appendChild(document.createTextNode(bit));
    });
  });
  return el;
}

function link(label: string, href: string) {
  const a = h('a', '', label);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

function select<T extends string>(options: [T, string][], get: () => T, set: (v: T) => void, label: string) {
  const s = h('select', 'mjc-g-chip');
  s.setAttribute('aria-label', label);
  options.forEach(([value, text]) => {
    const o = h('option', '', text);
    o.value = value;
    s.appendChild(o);
  });
  const paint = () => {
    s.value = get();
    s.classList.toggle('is-set', s.selectedIndex > 0);
  };
  s.addEventListener('change', () => (set(s.value as T), paint()));
  paint();
  return s;
}

export interface GuideOptions {
  slug?: string;
  tab?: 'features' | 'email';
  query?: string;
}

/** Remembered while the page lives. */
const memory: { query: string; category: Category; tier: Tier | ''; breaks: string; tab: 'features' | 'email' } = {
  query: '',
  category: 'all',
  tier: '',
  breaks: '',
  tab: 'features',
};

let closeOpen: ((silent?: boolean) => void) | null = null;

/** Fired with the guide's place (for the address bar) while it's open, `null` when the user closes it. */
export const evCompatGuide = 'compat:guide';

export interface GuidePlace {
  /** Feature the user picked or opened ('' while showing the first result). */
  slug: string;
  tab: 'features' | 'email';
  query: string;
}

/** Close the guide without announcing it (the app's router already moved on). */
export const closeCompatGuide = () => closeOpen?.(true);
/** Close the guide as the user would (the router follows), e.g. the app menu's Projects. */
export const leaveCompatGuide = () => closeOpen?.(false);
export const isCompatGuideOpen = () => closeOpen !== null;

/** Features of the current email that may break, for "This email" and export checks. */
export function emailIssues(editor: Editor): CompatIssue[] {
  if (!compatData()) return [];
  let src = '';
  try {
    src = templateSource(editor);
  } catch {
    return [];
  }
  return diagnose(src, { families: compatSettings().families, webFonts: getWebFonts(editor).map((f) => f.family), mah: isMahActive(editor) });
}

export function openCompatGuide(editor: Editor, opts: GuideOptions = {}) {
  closeOpen?.(true);
  ensureGuideStyles();
  const state = { ...memory, query: opts.query ?? memory.query, tab: opts.tab ?? (opts.slug ? 'features' : memory.tab), slug: opts.slug || '' };
  /** A feature the user chose (not the first result shown by default). */
  let picked = !!opts.slug;
  let announced = '';
  const announce = () => {
    const place: GuidePlace = { slug: picked ? state.slug : '', tab: state.tab, query: state.query.trim() };
    const key = JSON.stringify(place);
    if (key === announced || !root.isConnected) return;
    announced = key;
    editor.trigger(evCompatGuide, place);
  };
  const targets = () => targetsFor(compatSettings().families);

  const root = h('div', 'mjc-guide');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', COMPAT_NAME);

  /* ---------------- header: title · search · inboxes, close ---------------- */
  const head = h('div', 'mjc-g-head');
  const search = h('div', 'mjc-g-search');
  search.innerHTML = uiIcon('search');
  const input = h('input');
  input.type = 'search';
  input.placeholder = 'Search a property, tag or unit — gap, <video>, rem, :hover';
  input.setAttribute('aria-label', 'Search');
  input.value = state.query;
  search.appendChild(input);
  const end = h('div', 'mjc-g-end');
  const clientsBtn = h('button', 'mjc-g-btn');
  clientsBtn.type = 'button';
  clientsBtn.setAttribute('aria-expanded', 'false');
  clientsBtn.title = 'Which inboxes the verdicts are for';
  const closeBtn = h('button', 'mjc-g-btn mjc-g-icon');
  closeBtn.type = 'button';
  closeBtn.title = 'Close (Esc)';
  closeBtn.setAttribute('aria-label', 'Close');
  closeBtn.innerHTML = uiIcon('close');
  end.append(clientsBtn, closeBtn);
  head.append(h('div', 'mjc-g-title', COMPAT_NAME), search, end);

  const paintClientsBtn = () => {
    const n = compatSettings().families.length;
    clientsBtn.textContent = n === KEY_FAMILIES.length ? 'Main inboxes' : compatSettings().families.map(familyName).join(', ');
    clientsBtn.insertAdjacentHTML('beforeend', uiIcon('chevron'));
  };
  paintClientsBtn();
  let clientsPop: (HTMLElement & { dispose?: () => void }) | null = null;
  const closeClients = () => {
    clientsPop?.dispose?.();
    clientsPop?.remove();
    clientsPop = null;
    clientsBtn.setAttribute('aria-expanded', 'false');
  };
  clientsBtn.addEventListener('click', () => {
    if (clientsPop) return closeClients();
    const checks = clientChecks();
    clientsPop = Object.assign(h('div', 'mjc-g-clients'), { dispose: checks.dispose });
    clientsPop.append(h('p', '', 'Verdicts and code markers count these inboxes.'), checks);
    head.appendChild(clientsPop);
    clientsBtn.setAttribute('aria-expanded', 'true');
  });

  /* ---------------- side: tabs, filters, list ---------------- */
  const side = h('div', 'mjc-g-side');
  const tools = h('div', 'mjc-g-tools');
  const tabsHost = h('div');
  const filters = h('div', 'mjc-g-chips');
  // "Fails in …": one inbox at a time; click again to clear.
  const failChips = KEY_FAMILIES.map((fam) => {
    const b = h('button', 'mjc-g-chip');
    b.type = 'button';
    b.dataset.family = fam;
    b.title = `Only features that fail in ${familyName(fam)}`;
    b.addEventListener('click', () => {
      state.breaks = state.breaks === fam ? '' : fam;
      paintChips();
      renderList();
    });
    return b;
  });
  const paintChips = () =>
    failChips.forEach((b) => {
      const on = b.dataset.family === state.breaks;
      b.className = `mjc-g-chip${on ? ' is-on' : ''}`;
      b.setAttribute('aria-pressed', String(on));
      b.textContent = `Fails in ${familyName(b.dataset.family!)}`;
      on && b.insertAdjacentHTML('beforeend', uiIcon('close'));
    });
  paintChips();
  filters.append(
    ...failChips,
    select<Tier | ''>(
      [['', 'Any verdict'], ...TIERS.filter((t) => t.key !== 'unknown').map((t) => [t.key, t.short] as [Tier, string])],
      () => state.tier,
      (v) => ((state.tier = v), renderList()),
      'Verdict',
    ),
    select<Category>(
      (Object.keys(CATEGORY_LABEL) as Category[]).map((c) => [c, CATEGORY_LABEL[c]]),
      () => state.category,
      (v) => ((state.category = v), renderList()),
      'Type',
    ),
  );
  tools.append(tabsHost, filters);
  const count = h('div', 'mjc-g-count');
  const countText = h('span');
  const marksHead = h('span');
  count.append(countText, marksHead);
  const rows = h('div', 'mjc-g-rows');
  rows.setAttribute('role', 'listbox');
  rows.setAttribute('aria-label', 'Features');
  side.append(tools, count, rows);

  const detail = h('div', 'mjc-g-detail');
  const main = h('div', 'mjc-g-main');
  main.append(side, detail);
  root.append(head, main);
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
          ['email', `This email${compatData() ? ` (${n})` : ''}`, 'What this email uses that may break in your inboxes'],
        ],
        () => state.tab,
        (tab) => {
          state.tab = tab;
          state.slug = '';
          picked = false;
          renderList();
        },
        'Show',
      ),
    );
  };

  const matches = (f: CompatFeature) => {
    if (state.category !== 'all' && f.category !== state.category) return false;
    if (state.tier && verdict(f, targets()).tier !== state.tier) return false;
    if (state.breaks && !breaksIn(f, state.breaks, targetsFor([state.breaks]))) return false;
    return true;
  };

  function renderList() {
    Object.assign(memory, { query: state.query, category: state.category, tier: state.tier, breaks: state.breaks, tab: state.tab });
    const data = compatData();
    if (!data) return;
    emailGroups = groupIssues(emailIssues(editor));
    paintTabs();
    marksHead.textContent = '';
    marksHead.appendChild(familyMarks(null, compatSettings().families));
    rows.textContent = '';
    if (state.tab === 'email') {
      const q = state.query.trim();
      const pool = q ? new Set(searchFeatures(q).map((f) => f.slug)) : null;
      const groups = emailGroups.filter((g) => (!pool || pool.has(g.feature.slug)) && matches(g.feature));
      shown = groups.map((g) => g.feature);
      countText.textContent = groups.length ? `${groups.length} feature${groups.length === 1 ? '' : 's'} to look at` : '';
      groups.forEach((g) => rows.appendChild(row(g.feature, g)));
      !groups.length && rows.appendChild(h('div', 'mjc-g-empty', 'Nothing in this email breaks in your inboxes.'));
    } else {
      const base = state.query.trim() ? searchFeatures(state.query) : data.features.slice().sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
      shown = base.filter(matches);
      countText.textContent = shown.length === data.features.length ? `${shown.length} features` : `${shown.length} of ${data.features.length}`;
      shown.forEach((f) => rows.appendChild(row(f)));
      !shown.length && rows.appendChild(h('div', 'mjc-g-empty', 'Nothing matches. Try another word or fewer filters.'));
    }
    const keep = shown.find((f) => f.slug === state.slug);
    picked = picked && !!keep;
    renderDetail(keep || (window.innerWidth > 760 ? shown[0] : undefined));
    announce();
  }

  function row(f: CompatFeature, g?: IssueGroup) {
    const b = h('button', `mjc-g-row${f.slug === state.slug ? ' is-active' : ''}`);
    b.type = 'button';
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', String(f.slug === state.slug));
    b.dataset.slug = f.slug;
    const text = h('span', 'mjc-g-row-text');
    const name = h('span', 'mjc-g-row-name', f.title);
    g && g.hits.length > 1 && name.appendChild(h('span', 'mjc-g-row-n', ` · ${g.hits.length}×`));
    text.append(name, h('span', 'mjc-g-row-sub', (f.description || CATEGORY_LABEL[f.category] || '').replace(/`/g, '')));
    b.append(text, familyMarks(f, compatSettings().families));
    b.addEventListener('click', () => {
      rows.querySelectorAll('.is-active').forEach((el) => (el.classList.remove('is-active'), el.setAttribute('aria-selected', 'false')));
      b.classList.add('is-active');
      b.setAttribute('aria-selected', 'true');
      picked = true;
      renderDetail(f);
      root.classList.add('has-detail');
      announce();
    });
    return b;
  }

  function renderDetail(f: CompatFeature | undefined) {
    detail.textContent = '';
    detail.scrollTop = 0;
    if (!f) {
      root.classList.remove('has-detail');
      return;
    }
    state.slug = f.slug;
    const t = targets();
    const page = h('article', 'mjc-g-page');
    detail.appendChild(page);

    const back = h('button', 'mjc-g-btn mjc-g-back');
    back.type = 'button';
    back.innerHTML = `${uiIcon('undo')}<span>All results</span>`;
    back.addEventListener('click', () => root.classList.remove('has-detail'));

    const v = verdict(f, t);
    const type = f.category === 'others' ? 'Other' : CATEGORY_LABEL[f.category];
    page.append(back, h('h1', 'mjc-g-h1', f.title), h('p', 'mjc-g-meta', `${type}${f.tested ? ` · tested ${f.tested.slice(0, 7)}` : ''}`));
    f.description && page.appendChild(rich('p', 'mjc-g-desc', f.description));

    // Support by client: your inboxes in full, other clients with a problem, the rest folded.
    const byFam = new Map<string, SupportEntry[]>();
    allSupport(f).forEach((s) => byFam.set(s.family, [...(byFam.get(s.family) || []), s]));
    const chosen = new Set(compatSettings().families);
    const rank = (fam: string) => (chosen.has(fam) ? KEY_FAMILIES.indexOf(fam) : 99);
    const fams = Array.from(byFam.keys()).sort((a, b) => rank(a) - rank(b));
    const mine = fams.filter((fam) => chosen.has(fam));
    const others = fams.filter((fam) => !chosen.has(fam));
    const hasProblem = (fam: string) => byFam.get(fam)!.some((s) => s.code === 'n' || s.code === 'a');
    const inline = new Set<string>();

    // Verdict · bar · counts, over every platform of your inboxes.
    const tested = mine.flatMap((fam) => byFam.get(fam)!).filter((s) => s.code !== 'u');
    const n = { y: 0, a: 0, n: 0, u: 0 };
    tested.forEach((s) => n[s.code]++);
    const sum = h('div', 'mjc-g-sum');
    const bar = h('div', 'mjc-g-bar');
    tested
      .slice()
      .sort(bySupport)
      .forEach((s) => {
        const i = h('i');
        i.style.background = CODE_COLOR[s.code];
        s.code === 'y' && (i.style.opacity = '.5');
        bar.appendChild(i);
      });
    const tally = h('div', 'mjc-g-tally');
    (['n', 'a', 'y'] as SupportCode[]).forEach((c) => {
      const item = h('span');
      item.style.color = CODE_COLOR[c];
      item.title = `${CODE_LABEL[c]} in ${n[c]} of ${tested.length} platforms of your inboxes`;
      item.append(mark(c), h('b', '', String(n[c])));
      tally.appendChild(item);
    });
    tally.appendChild(h('span', '', `of ${tested.length}`));
    sum.append(tierMark(v.tier, true), bar, tally);
    tested.length && page.appendChild(sum);

    const alt = v.tier !== 'safe' && v.tier !== 'partial' ? alternativeFor(f.slug) : undefined;
    if (alt) {
      const dl = h('dl', 'mjc-g-instead');
      dl.append(h('dt', '', 'Instead'), rich('dd', '', alt));
      page.appendChild(dl);
    }

    const group = emailGroups.find((g) => g.feature.slug === f.slug);
    if (group) {
      page.appendChild(h('h2', 'mjc-g-sec', `In this email (${group.hits.length})`));
      const found = h('div', 'mjc-g-found');
      group.hits.slice(0, 6).forEach((i) => found.appendChild(h('code', '', i.hit.evidence)));
      page.appendChild(found);
    }

    const rows = (list: string[], other = false) => {
      const g = h('div', 'mjc-g-tl');
      list.forEach((fam) => {
        const ps = h('div', 'mjc-g-ps');
        const entries = byFam.get(fam)!.slice().sort(bySupport);
        const notes: string[] = [];
        entries.forEach((s) => {
          const p = h('span', `mjc-g-t is-${s.code}`);
          p.append(mark(s.code), h('span', '', platformName(s.platform)));
          const catchy = s.code === 'n' || s.code === 'a';
          if (catchy && s.notes.length) {
            p.appendChild(h('sup', '', s.notes.join(',')));
            s.notes.forEach((x) => !notes.includes(x) && notes.push(x));
          }
          p.title = `${CODE_LABEL[s.code]} · tested ${s.version}${s.was ? `\nBefore: ${CODE_LABEL[s.was.code].toLowerCase()} (${s.was.version})` : ''}${s.notes.map((x) => `\n${x}. ${f.notesByNum?.[x] || ''}`).join('')}`;
          ps.appendChild(p);
        });
        notes.forEach((x) => {
          if (!f.notesByNum?.[x]) return;
          inline.add(x);
          ps.appendChild(rich('span', 'mjc-g-note', `${x} · ${noteText(f.notesByNum[x])}`));
        });
        g.append(h('div', `mjc-g-fam${other ? ' is-other' : ''}`, compatData()?.families[fam]?.name || familyName(fam)), ps);
      });
      return g;
    };
    if (mine.length) {
      page.appendChild(h('h2', 'mjc-g-sec', 'Your inboxes'));
      page.appendChild(rows(mine));
    }
    if (others.length) {
      const failing = others.filter((fam) => byFam.get(fam)!.some((s) => s.code === 'n')).length;
      const head = h('h2', 'mjc-g-sec', 'Other clients');
      head.appendChild(h('small', '', failing ? `${failing} of ${others.length} fail somewhere` : `${others.length} clients`));
      page.appendChild(head);
      const shownOthers = others.filter(hasProblem);
      const folded = others.filter((fam) => !hasProblem(fam));
      shownOthers.length && page.appendChild(rows(shownOthers, true));
      if (folded.length) {
        const more = h('button', 'mjc-g-btn mjc-g-more', `${folded.length} more client${folded.length === 1 ? '' : 's'}, all working`);
        more.type = 'button';
        more.insertAdjacentHTML('beforeend', uiIcon('chevron'));
        more.addEventListener('click', () => more.replaceWith(rows(folded, true)));
        page.appendChild(more);
      }
    }

    // Notes not already shown under a client.
    const nums = Object.keys(f.notesByNum || {})
      .filter((x) => !inline.has(x))
      .sort((a, b) => +a - +b);
    if (f.notes || nums.length) {
      page.appendChild(h('h2', 'mjc-g-sec', 'Notes'));
      f.notes && page.appendChild(rich('p', 'mjc-g-p', f.notes));
      if (nums.length) {
        const ol = h('ol', 'mjc-g-notes');
        nums.forEach((x) => {
          const li = rich('li', '', f.notesByNum![x]);
          li.value = +x;
          ol.appendChild(li);
        });
        page.appendChild(ol);
      }
    }

    page.appendChild(h('h2', 'mjc-g-sec', 'Links'));
    const links = h('ul', 'mjc-g-links');
    const item = (label: string, href: string) => {
      const li = h('li');
      li.appendChild(link(label, href));
      links.appendChild(li);
    };
    item(`${f.title} on caniemail.com`, caniemailUrl(f.slug));
    Object.keys(f.links || {}).forEach((label) => /^https?:/.test(f.links![label]) && item(label, f.links![label]));
    page.appendChild(links);

    const credit = h('p', 'mjc-g-credit');
    credit.append('Data from ', link('caniemail.com', 'https://www.caniemail.com'), ' by Rémi Parmentier and contributors, MIT licence.');
    page.appendChild(credit);
  }

  /* ---------------- events ---------------- */
  let inputTimer: any = null;
  input.addEventListener('input', () => {
    clearTimeout(inputTimer);
    inputTimer = setTimeout(() => {
      state.query = input.value;
      state.slug = '';
      picked = false;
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
    return next;
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (clientsPop) closeClients();
      else if (root.classList.contains('has-detail') && window.innerWidth <= 760) root.classList.remove('has-detail');
      else close();
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (e.target === input || rows.contains(e.target as Node))) {
      e.preventDefault();
      const next = move(e.key === 'ArrowDown' ? 1 : -1);
      e.target !== input && next?.focus();
    }
  };
  const onDown = (e: MouseEvent) => clientsPop && !clientsPop.contains(e.target as Node) && !clientsBtn.contains(e.target as Node) && closeClients();
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('mousedown', onDown, true);
  closeBtn.addEventListener('click', () => close());
  const offSettings = onCompatSettings(() => {
    paintClientsBtn();
    renderList();
  });

  function close(silent = false) {
    if (!root.isConnected) return;
    closeClients();
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('mousedown', onDown, true);
    offSettings();
    root.remove();
    closeOpen = null;
    silent || editor.trigger(evCompatGuide, null);
  }
  closeOpen = close;
  announce();

  rows.appendChild(h('div', 'mjc-g-empty', 'Loading…'));
  loadCompat()
    .then(() => {
      if (!root.isConnected) return;
      renderList();
      if (state.slug) {
        (rows.querySelector('.is-active') as HTMLElement | null)?.scrollIntoView?.({ block: 'center' });
        root.classList.add('has-detail');
      }
    })
    .catch(() => {
      rows.textContent = '';
      rows.appendChild(h('div', 'mjc-g-empty', 'Couldn’t load the support data. Check the connection and open the guide again.'));
    });
  return close;
}
