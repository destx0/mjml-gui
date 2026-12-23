/** Test data of a project's email: XML cases, derived values, every case as .eml. */
import grapesjs, { Editor } from 'grapesjs';
import mahmail from '../../src';
import { cmdExportCases, cmdImportCases } from '../../src/core/contracts';
import { loadMahSource } from '../../src/mah/editor';
import { setTemplateDataStore } from '../../src/templating';
import { activeData, importXml, parseScenarios, renameScenario, serializeScenarios } from '../../src/templating/scenarios';

const XML = `<job type="Welcome">
  <letter id="L1"><firstName>Ana</firstName><total>20</total></letter>
  <letter id="L2"><firstName>Bo</firstName><total>5</total></letter>
</job>`;

describe('scenarios from an XML file', () => {
  const start = () => parseScenarios('{"firstName":"Zed"}')!;

  test('one for each record beside yours; the stand-in goes; a newer file replaces the older one’s', () => {
    expect(importXml(start(), XML, 'job.xml', true).list.map((s) => s.name)).toEqual(['L1', 'L2']);
    const both = importXml(start(), XML, 'job.xml');
    expect([both.active, ...both.list.map((s) => s.name)]).toEqual(['L1', 'Default', 'L1', 'L2']);
    const again = importXml(both, XML.replace('"L2"', '"L3"'), 'new.xml');
    expect(again.list.map((s) => s.name)).toEqual(['Default', 'L1', 'L3']);
    expect(again.xml).toEqual({ name: 'new.xml', cases: ['L1', 'L3'] });
  });

  test('derived values are worked out for each, and saved with them', () => {
    const s = { ...importXml(start(), XML, 'job.xml', true), derived: '#set($hello = "Hi $firstName")' };
    const back = parseScenarios(serializeScenarios(renameScenario(s, 'L1', 'First')))!;
    expect(back.xml?.cases).toEqual(['First', 'L2']);
    expect(activeData(back)).toMatchObject({ firstName: 'Ana', hello: 'Hi Ana' });
    expect(back.list[0].data.hello).toBeUndefined();
    // Lines that don't run: the values as they are.
    expect(activeData({ ...back, derived: '#set($a = ' }).firstName).toBe('Ana');
  });
});

describe('a project’s email', () => {
  let editor: Editor;
  let saved: string | null = null;
  const blobs: Blob[] = [];

  beforeEach(() => {
    saved = null;
    blobs.length = 0;
    (URL as any).createObjectURL = vi.fn((b: Blob) => (blobs.push(b), 'blob:test'));
    (URL as any).revokeObjectURL = vi.fn();
    return new Promise<void>((done) => {
      editor = grapesjs.init({ container: '#gjs', plugins: [mahmail] });
      editor.getModel().loadOnStart();
      editor.on('change:readyLoad', () => done());
    });
  });

  afterEach(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    editor.destroy();
  });

  test('an XML file becomes its cases; every case downloads as .eml', async () => {
    setTemplateDataStore({ key: () => 'T', load: async () => saved, save: async (text: string) => void (saved = text) }, editor);
    loadMahSource(editor, { path: 'emails/T.mah', src: '<head><title>Hi $firstName</title></head>\n<body><p>Dear $firstName, $total</p></body>\n', files: {} });
    await editor.runCommand(cmdImportCases, { text: XML, name: 'job.xml' });
    expect(parseScenarios(saved)!.list.map((s) => s.name)).toEqual(['L1', 'L2']);

    const names = (await editor.runCommand(cmdExportCases, { names: ['L2'], force: true })) as unknown as string[];
    expect(names).toEqual([expect.stringMatching(/-L2\.eml$/)]);
    expect(await blobs[0].text()).toContain('Subject: Hi Bo');

    const all = (await editor.runCommand(cmdExportCases, { force: true })) as unknown as string[];
    expect(all).toHaveLength(2);
    const zip = await blobs[1].text();
    expect(zip).toContain('Subject: Hi Ana');
    expect(zip).toContain('Subject: Hi Bo');
  });
});
