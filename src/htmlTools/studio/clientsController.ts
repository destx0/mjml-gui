/**
 * Which clients the preview shows: one of them or several, their dark mode,
 * and what drawing found. The card in the view lists them (`ui.clients`).
 */
import { arrange, shownId } from '../../clientPreview/emulators';
import { Findings } from '../../clientPreview/draw';
import { findingsList } from '../../clientPreview/ui';
import { SummaryInfo } from '../renderCache';
import { ToolRun } from '../toolsInfo';
import { DEFAULT_SHOWN, Doc, REAL_IDS, VARIANTS, variantOf, variantTitle } from './types';
import type { StudioUi } from './ui.svelte';

export interface ClientsControllerDeps {
  ui: StudioUi;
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
}

export function createClientsController(deps: ClientsControllerDeps) {
  const { ui, getCurrent, getRun, keyFor, realSummaryFor, summaries, findingsBy, persistSettings, persistPrefs, paintStatus, renderPreview } = deps;
  const { prefs, settings } = ui;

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

  const closeFindings = () => {
    ui.findings = null;
  };

  const toggleFindings = () => {
    if (ui.findings) return closeFindings();
    if (settings.view !== 'one' || !getCurrent()) return;
    const f = REAL_IDS[settings.current] ? null : findingsBy.get(keyFor(settings.current));
    ui.findings = { client: variantOf(settings.current)!.name, list: findingsList(f || null) };
  };

  const pickClient = (id: string) => {
    settings.current = id;
    persistSettings();
    closeFindings();
    paintClients();
    paintStatus();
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
    paintClients();
    paintStatus();
    renderPreview();
  };

  const paintClients = () => {
    const ticked = new Set(shownIds());
    const hasRun = !!getCurrent() && !!getRun();
    ui.clients = arrange(VARIANTS).map((v) => {
      const real = !!REAL_IDS[v.id];
      const sum = hasRun ? (real ? realSummaryFor(v.id) : summaries.get(keyFor(v.id))) : undefined;
      const drawn = sum && sum.level !== 'busy' ? sum : null;
      return { id: v.id, group: v.group, name: v.short, title: `${variantTitle(v)}${drawn ? `\n${drawn.text}` : ''}`, ticked: ticked.has(v.id), failed: drawn?.level === 'error', real };
    });
  };

  const toggleDark = () => {
    settings.dark = !settings.dark;
    persistSettings();
    paintClients();
    renderPreview();
  };
  const toggleToolsFold = () => {
    prefs.toolsOpen = !prefs.toolsOpen;
    persistPrefs();
  };

  return {
    shownIds,
    currentSummary,
    paintClients,
    pickClient,
    toggleShown,
    followEmulators,
    setView,
    closeFindings,
    toggleFindings,
    toggleDark,
    toggleToolsFold,
  };
}
