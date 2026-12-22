/**
 * Studio case-data table view, `.eml` export (single / all cases),
 * disk case auto-save (`<dataDir>/cases/`), and folder batch ZIP export.
 */
import { esc, plural } from '../../core/dom';
import { zipStore } from '../../core/zip';
import { buildEml, EML_DEFAULTS } from '../../eml';
import { downloadFile } from '../../exportFiles';
import { loadProduction } from '../../loadProduction';
import { InlinePart } from '../../exportImages';
import { VELOCITY_SYNTAX_RE } from '../../templating/velocity';
import { DataSet, caseRows, renderCase } from '../dataSet';
import { createToolsRunner } from '../runner';
import { PageSettings } from '../store';
import { writeCasesToFolder } from '../studioFolder';
import { DERIVED_NAME } from '../studioTree';
import { titleOf } from '../toolsInfo';
import { StudioDom } from './domBuilder';
import { CLS, Doc, DocData, btn, h, safeName } from './types';

export interface CaseExportDeps {
  dom: StudioDom;
  settings: PageSettings;
  getDocs: () => Doc[];
  getCurrent: () => Doc | null;
  getPane: () => 'doc' | 'xml' | 'derived' | 'case' | 'cidmap';
  getFolder: () => FileSystemDirectoryHandle | null;
  folderName: () => string;
  isClosed: () => boolean;
  fromAddr: () => string;
  setOf: (d: Doc | null) => DataSet | null;
  dataOf: (d: Doc | null) => DocData | null;
  allData: Record<string, DocData>;
  ensureRead: (list: Doc[]) => Promise<void>;
  outputFor: (d: Doc) => Promise<string | null>;
  payloadOf: (html: string) => Promise<{ html: string; inline: InlinePart[] }>;
  ensureDataDir: (d: Doc, dd: DocData) => string;
  trackWrite: <T>(p: Promise<T>) => Promise<T>;
  persistData: (d: Doc) => void;
  refreshTree: () => void;
  say: (msg: string, level?: '' | 'ok' | 'error') => void;
}

export function createCaseExport(deps: CaseExportDeps) {
  const {
    dom,
    settings,
    getDocs,
    getCurrent,
    getPane,
    getFolder,
    folderName,
    isClosed,
    fromAddr,
    setOf,
    dataOf,
    allData,
    ensureRead,
    outputFor,
    payloadOf,
    ensureDataDir,
    trackWrite,
    persistData,
    refreshTree,
    say,
  } = deps;
  const { caseView, codeBody, caseFilter, caseEmlBtn, wrapBtn } = dom;

  const casesTimers = new Map<string, number>();

  const showCaseView = (on: boolean) => {
    caseView.hidden = !on;
    codeBody.style.display = on ? 'none' : '';
    caseFilter.hidden = !on;
    caseEmlBtn.hidden = !on;
    wrapBtn.hidden = on;
    if (!on) caseFilter.value = '';
  };

  const paintCaseView = () => {
    if (getPane() !== 'case' || caseView.hidden) return;
    caseView.innerHTML = '';
    const d = getCurrent();
    const set = setOf(d);
    const dd = dataOf(d);
    const c = set && dd ? set.cases[dd.active] : null;
    if (!d || !c || !dd) {
      caseView.append(h('div', `${CLS}-case-empty`, 'No cases: the XML has no repeated record.'));
      return;
    }
    let rows;
    try {
      rows = caseRows(c, dd.prelude);
    } catch (err) {
      caseView.append(
        h('div', `${CLS}-case-empty is-error`, esc(`${DERIVED_NAME} doesn’t run for this case: ${err instanceof Error ? err.message : String(err)}`)),
      );
      rows = caseRows(c, '');
    }
    const q = caseFilter.value.trim().toLowerCase();
    const shown = q ? rows.filter((r) => r.name.toLowerCase().includes(q) || r.value.toLowerCase().includes(q)) : rows;
    const table = h('table', `${CLS}-case-table`);
    const head = h('thead');
    head.innerHTML = '<tr><th>Name</th><th>Value</th><th>From</th></tr>';
    const body = h('tbody');
    shown.forEach((r) => {
      const tr = h('tr');
      if (r.group) tr.dataset.group = '';
      const name = h('td', `${CLS}-case-k`);
      const ref = `$${r.name}`;
      name.append(
        btn(`${CLS}-case-copy`, esc(ref), `Copy ${ref}`, async () => {
          try {
            await navigator.clipboard.writeText(ref);
            say(`Copied ${ref}`, 'ok');
          } catch {
            say('Couldn’t copy', 'error');
          }
        }),
      );
      const val = h('td', `${CLS}-case-v`);
      const text = h('span', `${CLS}-case-text`, r.value === '' ? 'empty' : esc(r.value));
      if (r.value === '') text.dataset.empty = '';
      text.title = r.full === '' ? 'Empty text' : r.full;
      val.append(text);
      if (r.flag !== undefined && r.value !== String(r.flag)) {
        const tag = h('span', `${CLS}-case-flag`, r.flag ? 'true' : 'false');
        tag.dataset.flag = String(r.flag);
        tag.title = `Counts as ${r.flag} in ==, != and .equals / .equalsIgnoreCase: true, True, TRUE and Yes are one flag here (No and false the other)`;
        val.append(tag);
      }
      const from = h('td', `${CLS}-case-from`, r.from === 'derived' ? (r.overrides ? 'derived · over XML' : 'derived') : 'XML');
      from.dataset.from = r.from;
      from.title = r.from === 'derived' ? `Set in ${DERIVED_NAME}${r.overrides ? ', over the value the XML gives' : ''}` : `From ${dd.xmlName}`;
      tr.append(name, val, from);
      body.append(tr);
    });
    table.append(head, body);
    caseView.append(table);
    if (!shown.length) caseView.append(h('div', `${CLS}-case-empty`, q ? 'Nothing matches the filter.' : 'This case has no values.'));
    caseFilter.title = `${shown.length} of ${plural(rows.length, 'value')} (name or value contains it) · Esc clears`;
  };

  const emlName = (d: Doc, label: string) => `${safeName(`${d.name.replace(/(\.vm)?\.html?$|\.vm$/i, '')}-${label}`)}.eml`;

  async function caseEml(d: Doc, i: number): Promise<{ name: string; eml: string }> {
    const set = setOf(d);
    const dd = dataOf(d);
    const c = set?.cases[i];
    if (!c || !dd) throw new Error('No such case');
    const out = await outputFor(d);
    if (!out) throw new Error(`${d.name} has no output yet`);
    const rendered = VELOCITY_SYNTAX_RE.test(out) ? renderCase(out, c, dd.prelude ?? '') : out;
    const { html, inline } = await payloadOf(rendered);
    const { plainText } = await loadProduction();
    const eml = buildEml(html, { from: fromAddr() || EML_DEFAULTS.from, to: EML_DEFAULTS.to, subject: titleOf(html, d.name), text: plainText(html) }, new Date(), inline);
    return { name: emlName(d, c.label), eml };
  }

  async function exportCaseEml(d: Doc, i: number) {
    try {
      const { name, eml } = await caseEml(d, i);
      downloadFile(eml, name, 'message/rfc822');
      say(`Exported ${name}`, 'ok');
    } catch (err) {
      say(`Couldn’t export the case: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  }

  async function exportAllEml(d: Doc) {
    const set = setOf(d);
    if (!set) return;
    say(`Exporting ${plural(set.cases.length, 'case')}…`);
    try {
      const enc = new TextEncoder();
      const used = new Set<string>();
      const entries = [];
      for (let i = 0; i < set.cases.length; i++) {
        const { name, eml } = await caseEml(d, i);
        let unique = name;
        for (let k = 2; used.has(unique.toLowerCase()); k++) unique = name.replace(/\.eml$/, ` (${k}).eml`);
        used.add(unique.toLowerCase());
        entries.push({ name: unique, data: enc.encode(eml) });
      }
      const zipName = `${safeName(d.name.replace(/(\.vm)?\.html?$|\.vm$/i, ''))}-cases.zip`;
      downloadFile(new Blob([zipStore(entries)], { type: 'application/zip' }), zipName, 'application/zip');
      say(`Exported ${plural(entries.length, 'case')} to ${zipName}`, 'ok');
    } catch (err) {
      say(`Couldn’t export the cases: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  }

  async function saveCasesForDoc(d: Doc, opts: { silent?: boolean } = {}): Promise<number> {
    const folder = getFolder();
    if (!folder || d.kind !== 'folder') {
      if (!opts.silent) say('Open a folder first to save cases on disk', 'error');
      return 0;
    }
    const set = setOf(d);
    const dd = dataOf(d);
    if (!set || !dd) return 0;
    const rootHandle = folder;
    if (!opts.silent) say(`Saving ${plural(set.cases.length, 'case')} (.eml + .html)…`);
    try {
      const out = await outputFor(d);
      if (!out || isClosed() || getFolder() !== rootHandle) return 0;
      const stem = d.name.replace(/(\.vm)?\.html?$|\.vm$/i, '');
      const hasVm = VELOCITY_SYNTAX_RE.test(out);
      const { plainText } = await loadProduction();
      const renderedCases = [];
      for (let i = 0; i < set.cases.length; i++) {
        const c = set.cases[i];
        const rendered = hasVm ? renderCase(out, c, dd.prelude ?? '') : out;
        const { html, inline } = await payloadOf(rendered);
        const eml = buildEml(html, { from: fromAddr() || EML_DEFAULTS.from, to: EML_DEFAULTS.to, subject: titleOf(html, d.name), text: plainText(html) }, new Date(), inline);
        renderedCases.push({ baseName: safeName(`${stem}-${c.label}`), html: rendered, eml });
      }
      if (isClosed() || getFolder() !== rootHandle) return 0;
      const dataDir = ensureDataDir(d, dd);
      const res = await trackWrite(writeCasesToFolder(rootHandle, dataDir, renderedCases));
      if (!opts.silent) say(`Saved ${plural(res.count, 'case')} (.eml + .html) to ${res.dir}/`, 'ok');
      return res.count;
    } catch (err) {
      if (!opts.silent) say(`Couldn’t save cases: ${err instanceof Error ? err.message : String(err)}`, 'error');
      return 0;
    }
  }

  function scheduleAutoSaveCases(d: Doc) {
    if (!getFolder() || d.kind !== 'folder' || !allData[d.id]?.autoSaveCases) return;
    const prev = casesTimers.get(d.id);
    if (prev) clearTimeout(prev);
    const t = window.setTimeout(() => {
      casesTimers.delete(d.id);
      if (!isClosed() && getFolder() && allData[d.id]?.autoSaveCases) void saveCasesForDoc(d, { silent: true });
    }, 900);
    casesTimers.set(d.id, t);
  }

  async function setAutoSaveCasesForDoc(d: Doc, on: boolean) {
    const dd = dataOf(d);
    if (!dd) return;
    dd.autoSaveCases = on;
    persistData(d);
    refreshTree();
    if (on) {
      await saveCasesForDoc(d);
    } else {
      say(`Auto-save cases turned off for ${d.name}`);
    }
  }

  async function exportBatch(keys: string[] | null, minify: boolean) {
    const docs = getDocs();
    const list = keys ? docs.filter((d) => keys.includes(d.id)) : docs.slice();
    if (!list.length) return;
    say(`${minify ? 'Minifying' : 'Exporting'} ${plural(list.length, 'email')}…`);
    await ensureRead(list);
    const runner = createToolsRunner();
    const enc = new TextEncoder();
    const used = new Set<string>();
    const entries = [];
    try {
      for (const d of list) {
        const r = await runner.run(d.text ?? '', minify ? { ...settings.tools, minify: true } : settings.tools, settings.chars);
        let name = d.kind === 'folder' ? d.path : d.name;
        for (let k = 2; used.has(name.toLowerCase()); k++) name = name.replace(/(\.[^./]+)?$/, ` (${k})$1`);
        used.add(name.toLowerCase());
        entries.push({ name, data: enc.encode(r?.html ?? d.text ?? '') });
      }
      const zipName = `${safeName(folderName() || 'emails')}-${minify ? 'minified' : 'export'}.zip`;
      downloadFile(new Blob([zipStore(entries)], { type: 'application/zip' }), zipName, 'application/zip');
      say(`${minify ? 'Minified' : 'Exported'} ${plural(entries.length, 'email')} to ${zipName}`, 'ok');
    } catch (err) {
      say(`Couldn’t export: ${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      runner.dispose();
    }
  }

  return {
    casesTimers,
    showCaseView,
    paintCaseView,
    exportCaseEml,
    exportAllEml,
    saveCasesForDoc,
    scheduleAutoSaveCases,
    setAutoSaveCasesForDoc,
    exportBatch,
    dispose: () => {
      casesTimers.forEach((t) => clearTimeout(t));
      casesTimers.clear();
    },
  };
}
