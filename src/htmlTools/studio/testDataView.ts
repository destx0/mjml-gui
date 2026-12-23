/**
 * The open email's test data in the editor's place: the same panel as a
 * project's Data tab (src/testData). Studio keeps no copy of its own: cases
 * and values are read from the email's XML file and written back into it, the
 * derived values are `derived.vm`.
 */
import { velocity } from '../../templating/velocity';
import { TestData, TestDataController, createTestData } from '../../testData/controller';
import type { DataSet } from '../../testData/dataSet';
import { PreviewSwitch } from '../../testData/state.svelte';
import TestDataPanel from '../../testData/TestDataPanel.svelte';
import { duplicateCase, editCase, newCaseXml, removeCase, renameCase } from '../../testData/xmlEdit';
import { Mounted, mountComponent } from '../../ui/kit';
import type { Pane } from './dataController';
import type { StudioDom } from './domBuilder';
import { DEFAULT_XML, Doc, DocData } from './types';

export interface TestDataViewDeps {
  dom: StudioDom;
  getCurrent: () => Doc | null;
  getPane: () => Pane;
  dataOf: (d: Doc | null) => DocData | null;
  setOf: (d: Doc | null) => DataSet | null;
  parsedOf: (d: Doc | null) => { error: string } | null;
  /** The email with the tools applied, its Velocity in it. */
  output: () => string;
  /** The XML or `derived.vm` changed here: saved and drawn a moment later. */
  editData: (d: Doc, kind: 'xml' | 'derived', text: string) => void;
  attachXml: (d: Doc, text: string, name: string) => boolean;
  removeData: (d: Doc) => void;
  pickCase: (d: Doc, index: number) => void;
  setDataOn: (d: Doc, on: boolean) => void;
  openPane: (d: Doc, pane: Pane) => void;
  exportCaseEml: (d: Doc, index: number) => Promise<void>;
  exportAllEml: (d: Doc) => Promise<void>;
}

export function createTestDataView(deps: TestDataViewDeps) {
  const { dom, getCurrent, getPane, dataOf, setOf, parsedOf, output, editData, attachXml, removeData, pickCase, setDataOn, openPane, exportCaseEml, exportAllEml } = deps;
  const { caseView, codeBody, wrapBtn } = dom;

  const preview = new PreviewSwitch(() => {
    const d = getCurrent();
    if (d) setDataOn(d, !preview.on);
  });

  /** Runs with the open email and its cases; nothing when it has none. */
  const withCases = (run: (d: Doc, dd: DocData, set: DataSet) => void) => {
    const d = getCurrent();
    const dd = dataOf(d);
    const set = setOf(d);
    if (d && dd && set) run(d, dd, set);
  };

  const create = () =>
    createTestData({
      language: velocity,
      read: (): TestData | null => {
        const d = getCurrent();
        if (!d) return null;
        const dd = dataOf(d);
        const set = setOf(d);
        const error = parsedOf(d)?.error;
        return {
          key: d.id,
          cases: set ? set.cases.map((c) => ({ name: c.label, title: c.title, values: c.values })) : [],
          active: dd?.active ?? 0,
          derived: dd?.prelude ?? '',
          source: dd && set && !set.own ? dd.xmlName : '',
          problem: error ? `${dd!.xmlName}: ${error}` : '',
        };
      },
      template: () => getCurrent()?.text ?? '',
      output,
      pick: (i) => withCases((d) => pickCase(d, i)),
      add: (name, values) => {
        const d = getCurrent();
        if (!d) return;
        if (!setOf(d)) return void attachXml(d, newCaseXml(name, values ?? {}), DEFAULT_XML);
        withCases((_, dd) => {
          const at = dd.active;
          editData(d, 'xml', duplicateCase(dd.xml, at, name));
          pickCase(d, at + 1);
        });
      },
      addAll: (cases) =>
        withCases((d, dd, set) => {
          const last = set.cases.length - 1;
          const from = set.cases[last].values;
          editData(d, 'xml', cases.reduce((xml, c, i) => editCase(duplicateCase(xml, last + i, c.name), last + i + 1, i ? cases[i - 1].values : from, c.values, true), dd.xml));
        }),
      rename: (i, name) => withCases((d, dd) => editData(d, 'xml', renameCase(dd.xml, i, name))),
      remove: (i) =>
        withCases((d, dd) => {
          const at = dd.active;
          editData(d, 'xml', removeCase(dd.xml, i));
          if (i < at) pickCase(d, at - 1);
        }),
      setValues: (now) => withCases((d, dd, set) => editData(d, 'xml', editCase(dd.xml, dd.active, set.cases[dd.active].values, now))),
      setDerived: (text) => withCases((d) => editData(d, 'derived', text)),
      importXml: (text, name) => {
        const d = getCurrent();
        // It says itself, in the status bar, what is wrong with the file.
        if (d && !attachXml(d, text, name)) throw new Error('Not valid XML');
      },
      exportEml: async (i) => {
        const d = getCurrent();
        if (d) await (i === null ? exportAllEml(d) : exportCaseEml(d, i));
      },
      editDerived: () => withCases((d) => openPane(d, 'derived')),
      editXml: () => {
        const d = getCurrent();
        if (d) openPane(d, 'xml');
      },
      clear: () => {
        const d = getCurrent();
        if (d) removeData(d);
      },
      textOnly: () => !setOf(getCurrent())?.own,
    });

  let data: TestDataController | null = null;
  let mounted: Mounted | null = null;

  /** Follows the email, its data and which case is shown. */
  const paint = () => {
    if (getPane() !== 'case' || caseView.hidden) return;
    data = data ?? create();
    preview.on = !!dataOf(getCurrent())?.on;
    data.changed();
    mounted = mounted ?? mountComponent(TestDataPanel, { data, preview }, caseView);
  };

  const show = (on: boolean) => {
    caseView.hidden = !on;
    codeBody.style.display = on ? 'none' : '';
    wrapBtn.hidden = on;
  };

  return {
    show,
    paint,
    dispose: () => {
      data?.dispose();
      mounted?.destroy();
    },
  };
}
