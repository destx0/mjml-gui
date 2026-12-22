/**
 * Studio Clients & Tools card controller: brand tabs, version list, tools switches,
 * view toggle (One / All), dark toggle, and findings popover.
 */
import { arrange, shownGroups, shownId } from '../../clientPreview/emulators';
import { clientGroupIcon } from '../../clientPreview/clientIcons';
import { Findings } from '../../clientPreview/draw';
import { findingsList } from '../../clientPreview/ui';
import { esc, kb, plural } from '../../core/dom';
import { uiIcon } from '../../icons';
import { SummaryInfo } from '../renderCache';
import { PageSettings } from '../store';
import { CHAR_GROUPS, TOOLS, ToolRun, bytesOf, charOptionLive, deltaText } from '../toolsInfo';
import { StudioDom } from './domBuilder';
import { CLS, DEFAULT_SHOWN, Doc, Prefs, REAL_IDS, VARIANTS, btn, h, variantOf, variantTitle } from './types';

export interface ClientsControllerDeps {
  dom: StudioDom;
  settings: PageSettings;
  prefs: Prefs;
  getCharsOpen: () => boolean;
  getCurrent: () => Doc | null;
  getRun: () => ToolRun | null;
  keyFor: (clientId: string) => string;
  realSummaryFor: (clientId: string) => SummaryInfo | undefined;
  summaries: Map<string, SummaryInfo>;
  findingsBy: Map<string, Findings>;
  persistSettings: () => void;
  persistPrefs: () => void;
  paintStatus: () => void;
  renderPreview: () => void;
  /** Settings, where they are put in order and hidden. */
  openEmulators: (setting?: string) => void;
}

export function createClientsController(deps: ClientsControllerDeps) {
  const {
    dom,
    settings,
    prefs,
    getCharsOpen,
    getCurrent,
    getRun,
    keyFor,
    realSummaryFor,
    summaries,
    findingsBy,
    persistSettings,
    persistPrefs,
    paintStatus,
    renderPreview,
    openEmulators,
  } = deps;
  const {
    tools,
    toolsHead,
    toolsBody,
    charsPanel,
    allToolsSw,
    toolRows,
    clientList,
    workers,
    viewSeg,
    darkBtn,
    summaryEl,
    rerenderBtn,
    findingsPop,
  } = dom;

  const shownIds = () => {
    const list = arrange(VARIANTS).map((v) => v.id);
    const ids = list.filter((id) => settings.shown.includes(id));
    if (ids.length) return ids;
    const usual = list.filter((id) => DEFAULT_SHOWN.includes(id));
    return usual.length ? usual : list;
  };

  const currentSummary = (): SummaryInfo | undefined => {
    if (!getCurrent() || !getRun() || settings.view !== 'one') return undefined;
    if (REAL_IDS[settings.current]) return realSummaryFor(settings.current);
    return summaries.get(keyFor(settings.current));
  };

  let browseGroup: string | null = null;
  const shownGroup = () => {
    const groups = shownGroups(VARIANTS);
    const g = browseGroup ?? variantOf(settings.current)?.group;
    return g && groups.includes(g) ? g : groups[0];
  };

  const closeFindings = () => {
    findingsPop.hidden = true;
  };

  const toggleFindings = () => {
    if (!findingsPop.hidden) return closeFindings();
    if (settings.view !== 'one' || !getCurrent()) return;
    const f = REAL_IDS[settings.current] ? null : findingsBy.get(keyFor(settings.current));
    findingsPop.innerHTML = '';
    const head = h('div', `${CLS}-findings-head`, `<span>${esc(variantOf(settings.current)!.name)}</span>`);
    head.append(btn(`${CLS}-btn ${CLS}-btn-xs ${CLS}-btn-icon`, uiIcon('close'), 'Close', () => closeFindings()));
    findingsPop.append(head, findingsList(f || null));
    findingsPop.hidden = false;
  };

  const paintTools = () => {
    const r = getRun();
    const cur = getCurrent();
    tools.classList.toggle('is-collapsed', !prefs.toolsOpen);
    toolRows.forEach(({ id, label, delta, sw }) => {
      const on = settings.tools[id];
      sw.setAttribute('aria-checked', String(on));
      label.classList.toggle('is-off', !on);
      const step = r?.steps.find((s) => s.id === id);
      delta.textContent = step ? deltaText(step) : '';
    });
    const more = toolsBody.querySelector<HTMLElement>(`.${CLS}-tmore`);
    const charsOpen = getCharsOpen();
    more?.setAttribute('aria-expanded', String(charsOpen));
    charsPanel.hidden = !charsOpen;
    charsPanel.querySelectorAll<HTMLElement>('[data-opt]').forEach((sw) => {
      const info = CHAR_GROUPS.flatMap((g) => g.items).find((i) => i.id === sw.dataset.opt)!;
      sw.setAttribute('aria-checked', String(settings.chars[info.id]));
      const live = settings.tools.chars && charOptionLive(info, settings.chars);
      live ? delete sw.parentElement!.dataset.idle : (sw.parentElement!.dataset.idle = '');
    });
    const onCount = TOOLS.filter((t) => settings.tools[t.id]).length;
    allToolsSw.setAttribute('aria-checked', onCount === TOOLS.length ? 'true' : onCount ? 'mixed' : 'false');
    allToolsSw.title = onCount === TOOLS.length ? 'Turn every tool off' : 'Turn every tool on';
    allToolsSw.setAttribute('aria-label', allToolsSw.title);
    const total = toolsHead.querySelector(`.${CLS}-tools-delta`) as HTMLElement;
    const input = cur?.text ? bytesOf(cur.text) : 0;
    total.textContent = r && input ? `${r.bytes <= input ? '−' : '+'}${Math.abs(Math.round((1 - r.bytes / input) * 100))}%` : '';
    total.title = r && input ? `${kb(input)} → ${kb(r.bytes)}` : '';
  };

  const paintCenterBar = () => {
    viewSeg.querySelectorAll<HTMLElement>('[data-view]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.view === settings.view)));
    darkBtn.setAttribute('aria-pressed', String(settings.dark));
    const sum = currentSummary();
    summaryEl.textContent = !sum ? '' : sum.issues ? (sum.changes ? plural(sum.changes, 'change') : '') : sum.text;
    summaryEl.title = sum?.title || '';
    summaryEl.dataset.level = sum?.level || '';
    rerenderBtn.disabled = !getCurrent() || !getRun();
    paintStatus();
  };

  const pickClient = (id: string) => {
    settings.current = id;
    browseGroup = null;
    persistSettings();
    closeFindings();
    paintClients();
    paintStatus();
    paintCenterBar();
    renderPreview();
  };

  /** Settings → Emulators changed what is listed: a hidden client gives way to the first one left. */
  const followEmulators = () => {
    const next = shownId(VARIANTS, settings.current);
    if (next !== settings.current) return pickClient(next);
    paintClients();
    paintStatus();
    if (settings.view === 'all') renderPreview();
  };

  const toggleShown = (id: string) => {
    const now = new Set(shownIds());
    if (now.has(id)) {
      if (now.size === 1) return;
      now.delete(id);
    } else now.add(id);
    settings.shown = VARIANTS.map((c) => c.id).filter((x) => now.has(x));
    if (settings.shown.length === DEFAULT_SHOWN.length && DEFAULT_SHOWN.every((x) => now.has(x))) settings.shown = [];
    persistSettings();
    paintClients();
    paintStatus();
    renderPreview();
  };

  const setView = (view: 'one' | 'all') => {
    if (settings.view === view) return;
    settings.view = view;
    persistSettings();
    closeFindings();
    paintCenterBar();
    paintClients();
    paintStatus();
    renderPreview();
  };

  const paintClients = () => {
    const focusedTab = document.activeElement?.closest?.(`.${CLS}-ctab`) as HTMLElement | null;
    clientList.innerHTML = '';
    const one = settings.view === 'one';
    const ticked = new Set(shownIds());
    const hasRun = !!(getCurrent() && getRun());
    const open = shownGroup();

    const tabs = h('div', `${CLS}-ctabs`);
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'Email clients');
    const groups = shownGroups(VARIANTS);
    const listed = arrange(VARIANTS);
    groups.forEach((group, i) => {
      const items = listed.filter((c) => c.group === group);
      const nTicked = items.filter((c) => ticked.has(c.id)).length;
      const tab = btn(`${CLS}-ctab`, clientGroupIcon(group, `${CLS}-cicon`), one ? group : `${group}: ${nTicked} of ${items.length} shown`, () => {
        browseGroup = group;
        paintClients();
      });
      tab.dataset.group = group;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-label', group);
      tab.setAttribute('aria-selected', String(group === open));
      tab.tabIndex = group === open ? 0 : -1;
      if (!one && !nTicked) tab.dataset.empty = '';
      tab.addEventListener('keydown', (ev) => {
        const step = ev.key === 'ArrowRight' ? 1 : ev.key === 'ArrowLeft' ? -1 : 0;
        if (!step) return;
        ev.preventDefault();
        browseGroup = groups[(i + step + groups.length) % groups.length];
        paintClients();
        (clientList.querySelector(`.${CLS}-ctab[aria-selected="true"]`) as HTMLElement | null)?.focus();
      });
      tabs.append(tab);
    });
    clientList.append(tabs);

    const items = listed.filter((c) => c.group === open);
    const head = h('div', `${CLS}-cgroup`, `<span>${esc(open)}</span>`);
    if (!one) head.append(h('span', `${CLS}-cgroup-n`, `${items.filter((c) => ticked.has(c.id)).length} of ${items.length}`));
    head.append(btn(`${CLS}-cgroup-set`, uiIcon('settings'), 'Order and hide emulators', () => openEmulators()));
    clientList.append(head);
    const list = h('div', `${CLS}-crows`);
    list.setAttribute('role', 'tabpanel');
    list.setAttribute('aria-label', open);
    for (const v of items) {
      const row = h('div', `${CLS}-crow${one && v.id === settings.current ? ' is-active' : ''}`);
      row.setAttribute('role', one ? 'menuitemradio' : 'menuitemcheckbox');
      row.setAttribute('aria-checked', String(one ? v.id === settings.current : ticked.has(v.id)));
      row.tabIndex = 0;
      row.title = variantTitle(v);
      if (!one) {
        const chk = h('span', `${CLS}-chk`, uiIcon('check'));
        chk.setAttribute('aria-checked', String(ticked.has(v.id)));
        row.append(chk);
      }
      const name = h('span', `${CLS}-cname`);
      name.textContent = v.short;
      row.append(name);
      const sum = hasRun ? (REAL_IDS[v.id] ? realSummaryFor(v.id) : summaries.get(keyFor(v.id))) : undefined;
      if (sum && sum.level !== 'busy') {
        row.title += `\n${sum.text}`;
        if (sum.level === 'error') row.append(h('span', `${CLS}-cfail`, uiIcon('alert')));
      }
      const act = () => (one ? pickClient(v.id) : toggleShown(v.id));
      row.addEventListener('click', act);
      row.addEventListener('keydown', (ev) => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), act()));
      list.append(row);
    }
    clientList.append(list);
    workers.hidden = !items.some((v) => REAL_IDS[v.id]);
    if (focusedTab && !focusedTab.isConnected) (clientList.querySelector(`.${CLS}-ctab[aria-selected="true"]`) as HTMLElement | null)?.focus();
  };

  const toggleDark = () => {
    settings.dark = !settings.dark;
    persistSettings();
    paintCenterBar();
    paintClients();
    renderPreview();
  };
  const toggleToolsFold = () => {
    prefs.toolsOpen = !prefs.toolsOpen;
    persistPrefs();
    paintTools();
  };

  return {
    shownIds,
    currentSummary,
    paintTools,
    paintClients,
    pickClient,
    toggleShown,
    followEmulators,
    setView,
    paintCenterBar,
    closeFindings,
    toggleFindings,
    toggleDark,
    toggleToolsFold,
  };
}
