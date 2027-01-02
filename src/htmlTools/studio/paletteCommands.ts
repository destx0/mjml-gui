/**
 * Studio in the command palette: its files, the open email's sections and
 * classes, text in every email, and everything its buttons do.
 */
import { clientIcon } from '../../clientPreview/clientIcons';
import { arrange } from '../../clientPreview/emulators';
import { isCompatGuideOpen } from '../../compat/guideState';
import { PaletteItem, PaletteStep, providePlace } from '../../core/palette';
import type { UiIconName } from '../../icons';
import { bind, flip } from '../../palette/catalog';
import { tabsButton } from '../../ui/tabs';
import { inspectCommands } from '../../palette/sources/inspect';
import { askStep, branchStep } from '../../palette/steps';
import { textRows } from '../../palette/textSearch';
import { pref } from '../../settings/preferences';
import type { CodePaneHandle } from '../../codeEditor/codePane';
import { cssIndex } from '../../codeEditor/cssClasses';
import { outlineOf } from '../../codeEditor/htmlLanguage';
import type { OutlineNode } from '../../codeEditor/outline';
import type { PageSettings } from '../store';
import { CHAR_GROUPS, TOOLS, ToolId } from '../toolsInfo';
import type { createCaseExport } from './caseExport';
import type { createStudioReview } from './review';
import type { createClientsController } from './clientsController';
import type { createDataController } from './dataController';
import type { createEditPipeline } from './editPipeline';
import type { createEventsController } from './eventsController';
import type { createFolderController } from './folderController';
import type { createImageLibraryController } from './imageLibraryController';
import type { createLayoutController } from './layoutController';
import type { createOutlineController } from './outlineController';
import type { createPinsController } from './pinsController';
import type { createPrefetcher } from './prefetch';
import { DRAWER_RAILS, Doc, DrawerView, GRID_STEPS, Prefs, REAL_IDS, VARIANTS, XraySet, ZOOM_STEPS, isDirty, variantOf } from './types';
import { picturesOff, setPicturesOff } from '../../clientPreview/pictures';
import { leaf } from '../../versions/types';
import type { createStudioVersions } from './versionsController';
import type { StudioSend } from './send.svelte';
import type { createWorkerStatus } from './workerStatus';
import type { createXray } from './xray/overlay';
import type { createZoomController } from './zoomController';

export interface StudioParts {
  prefs: Prefs;
  settings: PageSettings;
  code: CodePaneHandle;
  folder: ReturnType<typeof createFolderController>;
  data: ReturnType<typeof createDataController>;
  clients: ReturnType<typeof createClientsController>;
  layout: ReturnType<typeof createLayoutController>;
  outline: ReturnType<typeof createOutlineController>;
  pins: ReturnType<typeof createPinsController>;
  zoom: ReturnType<typeof createZoomController>;
  edit: ReturnType<typeof createEditPipeline>;
  cases: ReturnType<typeof createCaseExport>;
  review: ReturnType<typeof createStudioReview>;
  send: StudioSend;
  addFiles: () => void;
  prefetch: ReturnType<typeof createPrefetcher>;
  worker: ReturnType<typeof createWorkerStatus>;
  events: ReturnType<typeof createEventsController>;
  images: ReturnType<typeof createImageLibraryController>;
  versions: ReturnType<typeof createStudioVersions>;
  /** The buttons' own handlers that aren't in a controller. */
  toggleWrap: () => void;
  showProblems: () => void;
  fixVelocity: () => void;
  isSyncing: () => boolean;
  toggleScrollSync: () => void;
  toggleRuler: () => void;
  xray: ReturnType<typeof createXray>;
  save: () => unknown;
  openDoc: (id: string, line?: number) => Promise<boolean>;
  close: () => void;
  isActive?: () => boolean;
}

const OUTLINE_ICON: Partial<Record<OutlineNode['kind'], UiIconName>> = { if: 'logic', branch: 'logic', loop: 'loop', velocity: 'data', mso: 'desktop', style: 'style', head: 'settings', region: 'outline', component: 'component' };
const percent = (z: number) => `${Math.round(z * 100)}%`;

export function provideStudioPlace(s: StudioParts): { note: () => void; off: () => void } {
  const { code, folder, data, settings, prefs, clients, layout } = s;
  const current = () => folder.getCurrent();

  const remove = (d: Doc) => (d.kind === 'folder' ? folder.removeFolderEmail(d) : folder.removeUpload(d));
  const files = () => {
    const folderName = folder.getFolder() ? folder.folderName() : '';
    const docs = folder.getDocs();
    const now = current();
    return docs
      .map(
        (d): PaletteItem => ({
          id: `studio:${d.id}`,
          title: d.name,
          detail: d.dir || (d.kind === 'upload' && folderName ? 'added here' : undefined),
          icon: 'code',
          group: 'Studio',
          keywords: d.path,
          value: isDirty(d) ? 'Unsaved' : undefined,
          checked: d === now,
          run: () => s.openDoc(d.id),
          runAt: (line) => s.openDoc(d.id, line),
          actions: () => [
            { id: 'open', title: 'Open', icon: 'code', run: () => s.openDoc(d.id) },
            { id: 'zip', title: 'Export it as a zip', icon: 'export', run: () => s.cases.exportBatch([d.id], pref('exportBatchMinify')) },
            { id: 'redraw', title: 'Draw its previews again', icon: 'reset', run: () => s.prefetch.rerenderAll(d) },
            { id: 'xml', title: data.dataOf(d) ? 'Open its test data' : 'Paste test data (XML)', icon: 'data', run: () => (data.dataOf(d) ? data.openPane(d, 'xml') : data.pasteXml(d)) },
            { id: 'remove', title: d.kind === 'folder' ? 'Delete the file…' : 'Remove it from the list', icon: 'trash', danger: true, run: () => remove(d) },
          ],
        }),
      )
      .concat(
        // What the open email's test data is made of.
        now && data.dataOf(now)
          ? (['xml', 'derived'] as const).map((pane): PaletteItem => ({ id: `studio:${now.id}:${pane}`, title: data.paneName(now, pane), detail: `test data of ${now.name}`, icon: 'data', group: 'Studio', run: () => data.openPane(now, pane) }))
          : [],
        s.images.cidMapText ? [{ id: 'studio:cid-map', title: 'cid-map.json', detail: 'image map', icon: 'tImage', group: 'Studio', run: () => data.openCidMap() } as PaletteItem] : [],
      );
  };

  /** Back to the email's own code, at an offset. */
  const jump = (start: number, end = start) => {
    const d = current();
    if (d && data.getPane() !== 'doc') data.openPane(d, 'doc');
    if (!prefs.left) layout.toggleLeft();
    if (code.getMode() === 'output') code.setMode('input');
    code.selectOffsets(start, start);
    code.revealOffset(start, end);
  };
  const symbols = () => {
    const d = current();
    if (!d || d.text === null) return [];
    const out: PaletteItem[] = [];
    const walk = (nodes: OutlineNode[], under: string) =>
      nodes.forEach((n) => {
        out.push({ id: `sec:${n.start}`, title: n.label, detail: n.detail, icon: OUTLINE_ICON[n.kind] || 'tSection', value: String(code.lineOfOffset(n.start)), keywords: `${n.kind} ${under}`, run: () => jump(n.headStart, n.headEnd) });
        walk(n.children, n.label);
      });
    walk(outlineOf(d.text), '');
    return out;
  };
  const classes = () => {
    const d = current();
    if (!d || d.text === null) return [];
    const idx = cssIndex(d.text);
    const by: Record<string, { rules: number[]; ends: number[]; uses: number[]; selector: string }> = Object.create(null);
    const at = (name: string) => by[name] || (by[name] = { rules: [], ends: [], uses: [], selector: '' });
    idx.selectorClasses.forEach((c) => {
      const o = at(c.name);
      o.rules.push(c.start);
      o.ends.push(c.end);
      if (!o.selector) o.selector = c.rule.selector;
    });
    idx.uses.forEach((u) => at(u.name).uses.push(u.start));
    return Object.keys(by)
      .sort()
      .map((name): PaletteItem => {
        const o = by[name];
        const go = (list: number[], i: number) => () => jump(list[i], list[i] + name.length);
        return {
          id: `css:${name}`,
          title: `.${name}`,
          detail: o.rules.length ? (o.selector === `.${name}` ? undefined : o.selector) : 'no rule for it',
          icon: 'style',
          value: `${o.rules.length} rule${o.rules.length === 1 ? '' : 's'}, used ${o.uses.length}×`,
          run: go(o.rules.length ? o.rules : o.uses, 0),
          actions: () =>
            o.rules
              .map((_, i): PaletteItem => ({ id: `rule:${i}`, title: `Rule on line ${code.lineOfOffset(o.rules[i])}`, detail: code.lineText(code.lineOfOffset(o.rules[i])).trim().slice(0, 80), icon: 'style', group: 'Rules', run: go(o.rules, i) }))
              .concat(o.uses.map((_, i): PaletteItem => ({ id: `use:${i}`, title: `Used on line ${code.lineOfOffset(o.uses[i])}`, detail: code.lineText(code.lineOfOffset(o.uses[i])).trim().slice(0, 80), icon: 'code', group: 'Used', run: go(o.uses, i) }))),
        };
      });
  };

  const text = async (query: string, alive: () => boolean) => {
    const docs = folder.getDocs().slice(0, pref('paletteTextFiles'));
    await folder.ensureRead(docs);
    if (!alive()) return [];
    const now = current();
    // The email on screen first.
    const list = now ? [now].concat(docs.filter((d) => d !== now)) : docs;
    return textRows(
      list.filter((d) => d.text !== null).map((d) => ({ id: `studio/${d.id}`, name: `${d.path} · Studio`, icon: 'code', text: d.text!, open: (line) => s.openDoc(d.id, line) })),
      query,
    );
  };

  /* ---------------- commands ---------------- */
  const clientStep = (): PaletteStep => ({
    title: 'Preview as an inbox',
    placeholder: 'Gmail, Outlook, Apple Mail…',
    items: () =>
      arrange(VARIANTS).map(
        (v): PaletteItem => ({
          id: `client:${v.id}`,
          title: v.name,
          detail: `${v.width} px`,
          iconHtml: clientIcon(v),
          group: v.group,
          checked: settings.view === 'one' && settings.current === v.id,
          run: () => {
            layout.showPreview();
            clients.setView('one');
            clients.pickClient(v.id);
          },
        }),
      ),
  });
  const shownStep = (): PaletteStep => ({
    title: 'Inboxes shown in All',
    items: () =>
      arrange(VARIANTS).map((v): PaletteItem => {
        const on = clients.shownIds().indexOf(v.id) >= 0;
        return { id: `shown:${v.id}`, title: v.name, iconHtml: clientIcon(v), group: v.group, checked: on, value: on ? 'Shown' : 'Not shown', keep: true, run: () => clients.toggleShown(v.id) };
      }),
  });
  const zoomStep = (): PaletteStep => {
    const now = s.zoom.currentZoom();
    const steps = settings.view === 'one' ? ZOOM_STEPS : GRID_STEPS;
    return askStep({
      title: 'Zoom',
      placeholder: 'A percentage, like 80',
      check: (t) => (/^\d{1,3}%?$/.test(t) && parseInt(t, 10) >= 20 && parseInt(t, 10) <= 300 ? '' : 'From 20 to 300'),
      run: (t) => s.zoom.setZoomTo(parseInt(t, 10) / 100),
      extra: (settings.view === 'one' ? [{ id: 'zoom:fit', title: 'Fit the width', icon: 'shrink', value: percent(s.zoom.fitNow()), run: () => s.zoom.setZoomTo(null) } as PaletteItem] : []).concat(
        steps.map((z): PaletteItem => ({ id: `zoom:${z}`, title: percent(z), icon: 'search', checked: now === z, run: () => s.zoom.setZoomTo(z) })),
      ),
    });
  };
  const engineStep = (): PaletteStep => ({
    title: 'Classic Outlook drawn by',
    items: () =>
      arrange(VARIANTS)
        .filter((v) => v.id === 'outlook' || !!REAL_IDS[v.id])
        .map((v): PaletteItem => ({ id: `engine:${v.id}`, title: v.id === 'outlook' ? 'The emulator' : REAL_IDS[v.id].mode === 'word' ? 'Word on this PC' : 'Classic Outlook on this PC', detail: v.id === 'outlook' ? 'instant, in the browser' : 'needs the Windows worker', icon: 'desktop', checked: settings.current === v.id, run: () => (layout.showPreview(), clients.setView('one'), clients.pickClient(v.id)) })),
  });
  const caseStep = (d: Doc) => (): PaletteStep => ({
    title: 'Test data case',
    placeholder: 'Letter type, or its number',
    items: () =>
      (data.setOf(d)?.cases || []).map((c, i): PaletteItem => ({ id: `case:${i}`, title: c.label, detail: `${i + 1}`, icon: 'data', checked: data.dataOf(d)?.active === i, run: () => data.pickCase(d, i) })),
  });
  const toolRows = (): PaletteItem[] =>
    TOOLS.map((t): PaletteItem => ({ id: `tool:${t.id}`, title: t.label, detail: t.title, icon: 'settings', group: t.group, checked: settings.tools[t.id], value: settings.tools[t.id] ? 'On' : 'Off', keep: true, run: () => s.edit.toggleTool(t.id) })).concat(
      CHAR_GROUPS.reduce<PaletteItem[]>(
        (all, g) =>
          all.concat(g.items.map((o): PaletteItem => ({ id: `char:${o.id}`, title: o.label, detail: o.title, icon: 'settings', group: `Fix characters · ${g.label}`, checked: settings.chars[o.id], value: settings.chars[o.id] ? 'On' : 'Off', keep: true, run: () => s.edit.toggleCharOpt(o.id) }))),
        [],
      ),
    );

  const commands = () => {
    const d = current();
    const pane = data.getPane();
    const inDoc = !!d && pane === 'doc';
    const dd = data.dataOf(d);
    const set = d ? data.setOf(d) : null;
    const docs = folder.getDocs();
    const conn = folder.getFolder();
    const insp = s.events.getInspector();
    /** Again: off. */
    const xraySet = (set: XraySet) => flip(s.xray.shows(set), () => (s.xray.shows(set) ? s.xray.toggle() : s.xray.set(set)));
    const tool = (id: ToolId) => flip(settings.tools[id], () => s.edit.toggleTool(id));
    const mode = (m: 'input' | 'output' | 'split') => ({ checked: code.getMode() === m, run: () => code.setMode(m) });
    const { state: vs, actions, branches } = s.versions.versions;
    const drawer = (view: DrawerView) => () => {
      if (!layout.drawerOn()) layout.toggleDrawer();
      if (prefs.drawerView !== view) s.outline.setDrawerView(view);
    };
    const drawerOn = layout.drawerOn();
    const shown = variantOf(settings.current);
    const before = lastOther();
    return bind({
      'studio.save': !!d && { detail: d.name, run: () => s.save() },
      'studio.new': () => folder.newFile(),
      'studio.add': () => s.addFiles(),
      'studio.folder': { detail: conn ? folder.folderName() : undefined, run: () => (folder.getPendingFolder() && !conn ? folder.reconnect() : folder.openFolder()) },
      'studio.sync': !!conn && (() => folder.syncFolder(true)),
      'studio.closeFolder': !!conn && { detail: folder.folderName(), run: () => folder.closeFolder() },
      'studio.input': !!d && mode('input'),
      'studio.output': !!d && mode('output'),
      'studio.split': !!d && mode('split'),
      'studio.format': inDoc && (() => s.outline.formatInput()),
      'studio.problems': !!d && (() => s.showProblems()),
      'studio.fixVelocity': inDoc && (() => s.fixVelocity()),
      'studio.wrap': flip(prefs.wrap, s.toggleWrap),
      'studio.copy': !!d && (() => s.edit.copyOutput()),
      'studio.download': !!d && (() => s.edit.downloadOutput()),
      'code.full': !!d && (() => layout.switchView()),
      'studio.left': flip(prefs.left, () => layout.toggleLeft()),
      'studio.right': flip(layout.rightOn(), () => layout.toggleRight()),
      'studio.clientsPlace': {
        title: prefs.clientsPlace === 'right' ? 'Float inboxes card' : 'Dock inboxes panel',
        icon: prefs.clientsPlace === 'right' ? 'external' : 'panelRight',
        run: () => layout.toggleClientsPlace(),
      },
      ...Object.fromEntries(DRAWER_RAILS.map((edge) => [`studio.rail.${edge}`, flip(prefs.drawerRail === edge, () => layout.setRail(edge))])),
      'studio.drawer': flip(drawerOn, () => layout.toggleDrawer()),
      'studio.files': drawer('files'),
      'studio.tabs': !!tabsButton('studio') && (() => tabsButton('studio')?.click()),
      'studio.outline': drawer('outline'),
      'studio.search': () => s.events.openSearch(),
      'studio.client': { value: settings.view === 'all' ? 'All' : shown?.short, deep: true, step: clientStep },
      'studio.clients': { value: `${clients.shownIds().length} of ${arrange(VARIANTS).length}`, step: shownStep },
      'studio.all': flip(settings.view === 'all', () => (layout.showPreview(), clients.setView(settings.view === 'all' ? 'one' : 'all'))),
      'studio.dark': flip(settings.dark, () => clients.toggleDark()),
      'studio.images': flip(picturesOff(), () => setPicturesOff(!picturesOff())),
      'studio.findings': !!d && settings.view === 'one' && (() => (layout.showPreview(), clients.toggleFindings())),
      'studio.zoom': !!d && { value: percent(s.zoom.currentZoom()), step: zoomStep },
      'studio.zoomIn': !!d && { keep: true, run: () => s.zoom.stepZoom(1) },
      'studio.zoomOut': !!d && { keep: true, run: () => s.zoom.stepZoom(-1) },
      'studio.zoomFit': !!d && (() => s.zoom.setZoomTo(null)),
      'studio.rerender': !!d && (() => s.prefetch.rerenderAll(d)),
      'studio.engine': { value: REAL_IDS[settings.current] ? (REAL_IDS[settings.current].mode === 'word' ? 'Word' : 'Outlook') : 'Emulator', step: engineStep },
      'studio.worker': () => s.worker.checkWorker(),
      'studio.sync.scroll': flip(s.isSyncing(), s.toggleScrollSync),
      'studio.ruler': flip(prefs.widthRuler, s.toggleRuler),
      'studio.xray': !!d && flip(prefs.xray, s.xray.toggle),
      'studio.xray.all': !!d && xraySet('all'),
      'studio.xray.distances': !!d && xraySet('distances'),
      'studio.xray.properties': !!d && xraySet('properties'),
      'studio.tools': { step: () => ({ title: 'All tools', items: toolRows }) },
      'studio.tool.mso': tool('mso'),
      'studio.tool.brackets': tool('brackets'),
      'studio.tool.velocity': tool('velocity'),
      'studio.tool.links': tool('links'),
      'studio.tool.chars': tool('chars'),
      'studio.tool.widows': tool('widows'),
      'studio.tool.inline': tool('inline'),
      'studio.tool.unused': tool('unused'),
      'studio.tool.names': tool('names'),
      'studio.tool.markers': tool('markers'),
      'studio.tool.minify': tool('minify'),
      'studio.data': !!d && !!dd && flip(dd.on, () => data.setDataOn(d, !dd.on)),
      'studio.case': !!d && !!set && { value: set.cases[dd!.active]?.label, step: caseStep(d) },
      'studio.caseNext': !!set && set.cases.length > 1 && (() => data.stepCase(1)),
      'studio.casePrev': !!set && set.cases.length > 1 && (() => data.stepCase(-1)),
      'studio.dataOpen': !!d && !!dd && { detail: dd.xmlName, run: () => data.openPane(d, 'xml') },
      'studio.derived': !!d && !!dd && (() => data.openPane(d, 'derived')),
      'studio.dataPanel': !!d && (() => data.openPane(d, 'case')),
      'studio.dataAdd': !!d && !dd && (() => data.pasteXml(d)),
      'studio.dataRemove': !!d && !!dd && { detail: dd.xmlName, danger: true, run: () => data.removeData(d) },
      'studio.cidMap': () => data.openCidMap(),
      'studio.pin': inDoc && (() => s.pins.togglePinAt(code.getCursorLine())),
      'studio.pinNext': !!d && (() => s.pins.stepPins(1)),
      'studio.pinPrev': !!d && (() => s.pins.stepPins(-1)),
      'studio.section': inDoc && (() => s.outline.addSection()),
      'studio.sectionNext': inDoc && (() => s.outline.stepSections(1)),
      'studio.sectionPrev': inDoc && (() => s.outline.stepSections(-1)),
      'studio.inspector': !!insp && flip(insp.isOpen(), () => insp.toggle()),
      ...(insp ? inspectCommands(() => insp.isOpen() || insp.toggle()) : {}),
      'studio.pick': !!insp && !!d && (() => (layout.showPreview(), insp.inspect())),
      'studio.send': !!d && (() => s.send.open()),
      'review.share': !!d && (() => s.review.share(d)),
      'studio.eml': !!d && !!set && { detail: set.cases[dd!.active]?.label, run: () => s.cases.exportCaseEml(d, dd!.active) },
      'studio.emlAll': !!d && !!set && { detail: `${set.cases.length} cases`, run: () => s.cases.exportAllEml(d) },
      'studio.casesSave': !!d && !!set && !!conn && d.kind === 'folder' && (() => s.cases.saveCasesForDoc(d)),
      'studio.zip': docs.length > 0 && { detail: `${docs.length} email${docs.length === 1 ? '' : 's'}${pref('exportBatchMinify') ? ', minified' : ''}`, run: () => s.cases.exportBatch(null, pref('exportBatchMinify')) },
      'studio.remove': !!d && { detail: d.name, danger: true, run: () => remove(d) },
      'studio.recent': !!before && { detail: before.name, run: () => s.openDoc(before.id) },
      // ⌘S writes the file here: no shortcut of its own.
      'version.save': vs.on && { keys: ['Mod+Shift+S'], detail: vs.changes.length ? `${vs.changes.length} changed` : 'nothing changed', run: () => actions.saveVersion() },
      'version.changes': drawer('changes'),
      'version.graph': drawer('graph'),
      'version.file': vs.on && !!vs.open && { detail: leaf(vs.open), run: () => s.versions.showFile(vs.open!) },
      'branch.switch': vs.on && { value: vs.branch, step: branchStep('Switch branch', branches.repo, false, branches.switchTo) },
      'branch.new': vs.on && (() => branches.create()),
      'branch.merge': vs.on && { detail: `into ${vs.branch}`, step: branchStep(`Merge into ${vs.branch}`, branches.repo, true, branches.merge) },
      'branch.delete': vs.on && { danger: true, step: branchStep('Delete a branch', branches.repo, true, branches.remove, true) },
      'app.close': s.close,
    });
  };

  /** The files shown, newest first (`note` runs as one opens): the one before this. */
  let trail: string[] = [];
  const note = () => {
    const id = current()?.id;
    if (id && trail[0] !== id) trail = [id].concat(trail.filter((t) => t !== id)).slice(0, 20);
  };
  const lastOther = () => {
    note();
    return folder.getDocs().filter((d) => d.id === trail[1])[0] || null;
  };
  const off = providePlace({ id: 'studio', priority: 60, active: () => (!s.isActive || s.isActive()) && !isCompatGuideOpen(), commands, files, symbols, symbolsHint: 'Go to a section of this email', classes, classesHint: 'Find a class of this email: its rules, → its uses', text });
  return { note, off };
}
