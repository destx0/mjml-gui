import { describe, expect, test, vi, beforeAll, beforeEach } from 'vitest';
import * as fsa from '../../src/workspace/fsa';
import { memRoot } from '../helpers/memoryFsa';
import { scanFolder } from '../../src/htmlTools/folderSync';
import { resetImageMemory } from '../../src/htmlTools/imageLibrary';
import { resetMemoryFiles } from '../../src/htmlTools/store';
import { openStudio } from '../../src/htmlTools/studio';
import { STUDIO_CONFIG_FILE } from '../../src/htmlTools/studioFolder';

vi.mock('../../src/clientPreview/models', () => ({ loadModels: vi.fn(() => Promise.resolve({})) }));
vi.mock('../../src/clientPreview/draw', () => ({
  drawEmail: vi.fn(async (_m: unknown, layer: HTMLElement) => {
    const frame = layer.ownerDocument.createElement('iframe');
    layer.appendChild(frame);
    return { frame, findings: { ready: 'ok', approximate: false, diagnostics: [], removed: [], missing: [], fonts: [], error: null } };
  }),
}));

// With no Worker here the tools run on this thread, loaded on first use: have them ready.
beforeAll(async () => {
  await Promise.all([import('../../src/htmlTools/tools'), import('../../src/production')]);
});

const MOCK_XML = `<job><dataSet type="APS-B001B">
  <letter transactionId="Case1">
    <firstName>Ana</firstName>
    <fundVal>100</fundVal>
  </letter>
  <letter transactionId="Case2">
    <firstName>Bo</firstName>
    <fundVal>250</fundVal>
  </letter>
</dataSet></job>`;

const MOCK_VM = [
  '<!doctype html><html><head><title>Hello $firstName</title></head><body>',
  '<img src="cid:heroBanner" width="600">',
  '<p>Hi $firstName, half is $fundVal50per</p>',
  '</body></html>',
].join('\n');

const mockEditor = () => ({ AssetManager: { getAll: () => [] }, getProjectData: () => ({}), on: () => {}, off: () => {}, trigger: () => {} }) as any;
const pic = (name: string, body = 'png-bytes') => new File([body], name, { type: 'image/png' });

describe('Studio local folder persistence', () => {
  beforeEach(() => {
    localStorage.clear();
    resetMemoryFiles();
    resetImageMemory();
  });

  test('saves created .vm, edits, XML, derived.vm, images, cid-map.json, cases (.eml + .html), and studio.json to the folder and restores after close with wiped browser storage', async () => {
    const root = memRoot();
    const page1 = openStudio(mockEditor());
    await page1.connectFolder(root);

    // 1. Create a new .vm email inside the folder -> welcome/welcome.vm
    await page1.createEmail('welcome.vm', MOCK_VM);
    expect(await fsa.readText(root, 'welcome/welcome.vm')).toBe(MOCK_VM);

    // 2. Edit the template and flush auto-save -> persisted directly to welcome/welcome.vm
    const editedVm = MOCK_VM.replace('Hi $firstName', 'Welcome $firstName');
    page1.setCode(editedVm);
    await page1.flushSaves();
    expect(await fsa.readText(root, 'welcome/welcome.vm')).toBe(editedVm);

    // 3. Attach XML test data -> welcome/APS-B001B.xml + auto-drafted welcome/derived.vm
    await page1.loadData(new File([MOCK_XML], 'APS-B001B.xml', { type: 'application/xml' }));
    await page1.flushSaves();
    expect(await fsa.readText(root, 'welcome/APS-B001B.xml')).toContain('transactionId="Case2"');
    const draftedDerived = await fsa.readText(root, 'welcome/derived.vm');
    expect(draftedDerived).toContain('#set($fundVal50per =');

    // Tree collapses welcome/ into a single group folder (no welcome/welcome/)
    expect(page1.treePaths()).toContain('welcome.vm/APS-B001B.xml');
    expect(page1.treePaths()).toContain('welcome.vm/derived.vm');
    expect(page1.treePaths()).toContain('welcome.vm/');
    expect(page1.treePaths()).not.toContain('welcome/');

    // 4. Edit derived.vm -> saved straight to welcome/derived.vm
    page1.openPath('welcome.vm/derived.vm');
    expect(page1.pane()).toBe('derived');
    page1.setCode('#set($fundVal50per = "999")');
    await page1.flushSaves();
    expect(await fsa.readText(root, 'welcome/derived.vm')).toBe('#set($fundVal50per = "999")');

    // 5. Add mismatched image + map image ID cid:heroBanner -> company-banner-2026.png
    await page1.addImages([pic('company-banner-2026.png', 'BANNER-DATA')]);
    expect(await fsa.exists(root, 'images/company-banner-2026.png')).toBe('file');
    await page1.setCidMap({ heroBanner: 'company-banner-2026.png' });
    await page1.flushSaves();
    expect(JSON.parse(await fsa.readText(root, 'images/cid-map.json'))).toEqual({ heroBanner: 'company-banner-2026.png' });

    const msg1 = await page1.message();
    expect(msg1.html).toContain('src="cid:heroBanner"');
    expect(msg1.inline).toHaveLength(1);
    expect(msg1.inline[0].cid).toBe('heroBanner');
    expect(msg1.inline[0].filename).toBe('company-banner-2026.png');

    // 6. Pick Case2, toggle dark mode, enable auto-save cases, and write both .eml + .html to welcome/cases/
    page1.openPath('welcome.vm/cases/Case2');
    const darkBtn = document.querySelector<HTMLButtonElement>('.mhw [data-dark]')!;
    darkBtn.click();
    await page1.setAutoSaveCases(true);
    await page1.flushSaves();

    const caseFiles = (await fsa.list(root, 'welcome/cases')).map((e) => e.name).sort();
    expect(caseFiles).toEqual(['welcome-Case1.eml', 'welcome-Case1.html', 'welcome-Case2.eml', 'welcome-Case2.html']);
    expect(await fsa.readText(root, 'welcome/cases/welcome-Case2.html')).toContain('Welcome Bo, half is 999');
    const case2Eml = await fsa.readText(root, 'welcome/cases/welcome-Case2.eml');
    expect(case2Eml).toContain('Content-ID: <heroBanner>');
    expect(case2Eml).toContain('Subject: Hello Bo');

    // scanFolder ignores derived.vm and cases/*.html
    const scanned = await scanFolder(root);
    expect(scanned.map((e) => e.path)).toEqual(['welcome/welcome.vm']);

    // studio.json saved settings, active case, dark mode, autoSaveCases
    const cfg = JSON.parse(await fsa.readText(root, STUDIO_CONFIG_FILE));
    expect(cfg.settings.dark).toBe(true);
    expect(cfg.emails['welcome/welcome.vm']).toMatchObject({
      dataDir: 'welcome',
      xmlFile: 'APS-B001B.xml',
      active: 1,
      on: true,
      autoSaveCases: true,
    });

    page1.close();

    // 7. Wipe ALL browser storage and reopen a fresh Studio instance on the same folder
    localStorage.clear();
    resetMemoryFiles();
    resetImageMemory();

    const page2 = openStudio(mockEditor());
    await page2.connectFolder(root);
    // Allow tools runner to finish processing the restored file
    await new Promise((r) => setTimeout(r, 40));

    expect(page2.treePaths()).toContain('welcome.vm/');
    expect(page2.treePaths()).toContain('welcome.vm/APS-B001B.xml');
    expect(page2.treePaths()).toContain('welcome.vm/derived.vm');
    expect(page2.treePaths()).toContain('Image library/cid-map.json');
    expect(page2.treePaths()).toContain('Image library/company-banner-2026.png');
    expect(page2.previewHtml()).toContain('Welcome Bo, half is 999');

    // Dark mode restored from studio.json
    expect(document.querySelector<HTMLButtonElement>('.mhw [data-dark]')?.getAttribute('aria-pressed')).toBe('true');

    // CID map restored from images/cid-map.json
    const msg2 = await page2.message();
    expect(msg2.inline).toHaveLength(1);
    expect(msg2.inline[0].cid).toBe('heroBanner');
    expect(msg2.inline[0].filename).toBe('company-banner-2026.png');

    page2.close();
  });

  test('auto-discovers XML, derived.vm, images, and cid-map.json even without studio.json', async () => {
    const root = memRoot();
    await fsa.writeFile(root, 'promo/promo.vm', '<p>Hi $firstName ($bonus)</p><img src="cid:badgeId">');
    await fsa.writeFile(root, 'promo/job.xml', MOCK_XML);
    await fsa.writeFile(root, 'promo/derived.vm', '#set($bonus = "GOLD")');
    await fsa.writeFile(root, 'images/star-badge.png', 'STAR');
    await fsa.writeFile(root, 'images/cid-map.json', JSON.stringify({ badgeId: 'star-badge.png' }));

    const page = openStudio(mockEditor());
    await page.connectFolder(root);
    await new Promise((r) => setTimeout(r, 40));

    expect(page.treePaths()).toContain('promo.vm/');
    expect(page.treePaths()).toContain('promo.vm/job.xml');
    expect(page.treePaths()).toContain('promo.vm/derived.vm');
    expect(page.previewHtml()).toContain('Hi Ana (GOLD)');

    const msg = await page.message();
    expect(msg.inline).toHaveLength(1);
    expect(msg.inline[0]).toMatchObject({ cid: 'badgeId', filename: 'star-badge.png' });

    // Explicit saveCasesToDisk writes both .eml and .html
    const count = await page.saveCasesToDisk();
    expect(count).toBe(2);
    expect(await fsa.exists(root, 'promo/cases/promo-Case1.eml')).toBe('file');
    expect(await fsa.exists(root, 'promo/cases/promo-Case1.html')).toBe('file');

    page.close();
  });

  test('open and closed folders of the tree come back with the folder, whatever pane was open', async () => {
    const root = memRoot();
    await fsa.writeFile(root, 'promo/promo.vm', '<p>Hi $firstName</p>');
    await fsa.writeFile(root, 'promo/job.xml', MOCK_XML);
    await fsa.writeFile(root, 'news/june/index.html', '<p>June</p>');
    await fsa.writeFile(root, 'images/star.png', 'STAR');
    const wait = () => new Promise((r) => setTimeout(r, 40));
    const row = (dir: string) =>
      document.querySelector('.mhw-tree file-tree-container')!.shadowRoot!.querySelector<HTMLElement>(`[data-item-path="${dir}"]`);
    const states = () => ['promo.vm/', 'news/', 'news/june/', 'Image library/'].map((d) => row(d)?.getAttribute('aria-expanded'));

    const page = openStudio(mockEditor());
    await page.connectFolder(root);
    await wait();
    expect(states()).toEqual(['true', 'true', 'true', 'false']);
    page.openPath('promo.vm/derived.vm');
    await wait();
    row('promo.vm/')!.querySelector<HTMLElement>('[data-item-section="icon"]')!.click();
    row('news/june/')!.click();
    row('Image library/')!.click();
    await wait();
    // Unsaved, it says so on its row, open or not.
    page.openPath('promo.vm/');
    page.setCode('<p>Hello $firstName</p>');
    await wait();
    expect(row('promo.vm/')!.dataset.itemGitStatus).toBe('modified');
    await page.flushSaves();
    page.close();

    const again = openStudio(mockEditor());
    await wait();
    await again.connectFolder(root);
    await wait();
    expect(states()).toEqual(['false', 'true', 'false', 'true']);
    again.close();
  });
});
