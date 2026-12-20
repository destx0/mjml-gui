/**
 * Editing settings sections: Code Editor (Monaco) & Studio / Previews.
 */
import { DEFAULT_VARIANT } from '../../clientPreview/clients';
import {
  OutlookEngine,
  fetchOutlookStatus,
  outlookEngine,
  setOutlookEngine,
  workerSummary,
} from '../../clientPreview/realOutlook';
import { el } from '../../core/dom';
import { loadSettings as loadStudioToolSettings, saveSettings as saveStudioToolSettings } from '../../htmlTools/store';
import { TOOLS } from '../../htmlTools/tools';
import { toast } from '../../workspace/ui/kit';
import { AppPreferences, LineNumbersMode, WhitespaceMode, appPreferences } from '../preferences';
import { CLS } from '../styles';
import { card, row, segmented, switchControl } from '../ui';

export function editorSection(): HTMLElement {
  const wrap = el('div');
  const prefs = appPreferences.get();

  const preview = el('pre', { class: `${CLS}-code-preview` });
  const updatePreview = (p: AppPreferences) => {
    const indent = ' '.repeat(p.editorTabSize);
    const sample = [
      `<table role="presentation" width="600">`,
      `${indent}#if($lead.Vip)`,
      `${indent}${indent}<tr><td style="padding: 16px;">Hello, $lead.FirstName!</td></tr>`,
      `${indent}#end`,
      `</table>`,
    ];
    preview.textContent =
      p.editorLineNumbers === 'off'
        ? sample.join('\n')
        : sample.map((line, i) => `${String(i + 1).padStart(2, ' ')}  ${line}`).join('\n');
    preview.style.fontSize = `${p.editorFontSize}px`;
    preview.style.lineHeight = `${Math.round(p.editorFontSize * 1.55)}px`;
    preview.style.whiteSpace = p.editorWordWrap ? 'pre-wrap' : 'pre';
    preview.style.fontVariantLigatures = p.editorLigatures ? 'normal' : 'none';
  };
  updatePreview(prefs);

  const fontSizeInput = el('input', {
    class: `${CLS}-input ${CLS}-input-num`,
    type: 'number',
    min: '10',
    max: '22',
    value: String(prefs.editorFontSize),
    'aria-label': 'Editor font size',
  }) as HTMLInputElement;
  fontSizeInput.addEventListener('change', () => {
    const next = appPreferences.set({ editorFontSize: Number(fontSizeInput.value) });
    fontSizeInput.value = String(next.editorFontSize);
    updatePreview(next);
  });

  const editorCard = card(
    'Monaco Code Editor',
    'Applies live to both Studio and the .mah Code Dock.',
    row('Font size (px)', 'Between 10 px and 22 px. Line height scales automatically.', fontSizeInput, { keywords: 'font size monaco text zoom' }),
    row(
      'Tab size',
      'Spaces per indentation level for HTML, CSS, and Velocity.',
      segmented<'2' | '4'>(
        [
          { value: '2', label: '2 spaces' },
          { value: '4', label: '4 spaces' },
        ],
        String(prefs.editorTabSize) as '2' | '4',
        (v) => updatePreview(appPreferences.set({ editorTabSize: v === '4' ? 4 : 2 })),
      ),
      { keywords: 'indent tab spaces formatting' },
    ),
    row(
      'Word wrap',
      'Wrap long HTML attributes and inline styles instead of scrolling horizontally.',
      switchControl(prefs.editorWordWrap, 'Word wrap', (on) => updatePreview(appPreferences.set({ editorWordWrap: on }))),
      { keywords: 'word wrap line wrap horizontal scroll' },
    ),
    row(
      'Line numbers',
      'Show absolute, relative, or hidden line numbers in the gutter.',
      segmented<LineNumbersMode>(
        [
          { value: 'on', label: 'On' },
          { value: 'relative', label: 'Relative' },
          { value: 'off', label: 'Off' },
        ],
        prefs.editorLineNumbers,
        (v) => updatePreview(appPreferences.set({ editorLineNumbers: v })),
      ),
      { keywords: 'line numbers gutter relative' },
    ),
    row(
      'Minimap',
      'Show the scaled code overview bar on the right side of the editor.',
      switchControl(prefs.editorMinimap, 'Minimap', (on) => updatePreview(appPreferences.set({ editorMinimap: on }))),
      { keywords: 'minimap overview scrollbar' },
    ),
    row(
      'Render whitespace',
      'Highlight spaces and tabs to spot trailing whitespace or mixed indentation.',
      segmented<WhitespaceMode>(
        [
          { value: 'none', label: 'None' },
          { value: 'boundary', label: 'Boundary' },
          { value: 'selection', label: 'Selection' },
          { value: 'all', label: 'All' },
        ],
        prefs.editorWhitespace,
        (v) => updatePreview(appPreferences.set({ editorWhitespace: v })),
      ),
      { keywords: 'whitespace spaces tabs invisible characters' },
    ),
    row(
      'Font ligatures',
      'Enable programming ligatures when supported by your monospace font.',
      switchControl(prefs.editorLigatures, 'Font ligatures', (on) => updatePreview(appPreferences.set({ editorLigatures: on }))),
      { keywords: 'ligatures font mono' },
    ),
  );
  editorCard.append(preview);
  wrap.append(editorCard);

  return wrap;
}

export function studioSection(): HTMLElement {
  const wrap = el('div');
  const prefs = appPreferences.get();

  const workerBadge = el('span', { class: `${CLS}-pill` }, 'Not checked');
  const checkWorkerBtn = el('button', { type: 'button', class: `${CLS}-btn` }, 'Check worker') as HTMLButtonElement;
  const probeWorker = async () => {
    checkWorkerBtn.disabled = true;
    workerBadge.textContent = 'Checking…';
    try {
      const status = await fetchOutlookStatus(true);
      const summary = workerSummary(status);
      workerBadge.textContent = summary.text;
      workerBadge.title = summary.title;
      workerBadge.className = `${CLS}-pill ${summary.state === 'on' ? `${CLS}-pill-ok` : `${CLS}-pill-warn`}`;
    } catch {
      workerBadge.textContent = 'Offline';
      workerBadge.className = `${CLS}-pill ${CLS}-pill-warn`;
    } finally {
      checkWorkerBtn.disabled = false;
    }
  };
  checkWorkerBtn.addEventListener('click', () => void probeWorker());

  const clipInput = el('input', {
    class: `${CLS}-input ${CLS}-input-num`,
    type: 'number',
    min: '50',
    max: '500',
    value: String(prefs.studioClipWarningKb),
    'aria-label': 'Gmail clip threshold (KB)',
  }) as HTMLInputElement;
  clipInput.addEventListener('change', () => {
    const next = appPreferences.set({ studioClipWarningKb: Number(clipInput.value) });
    clipInput.value = String(next.studioClipWarningKb);
  });

  const saveDelaySelect = el(
    'select',
    { class: `${CLS}-select`, 'aria-label': 'Auto-save delay' },
    el('option', { value: '300' }, 'Fast (300 ms)'),
    el('option', { value: '800' }, 'Balanced (800 ms)'),
    el('option', { value: '2000' }, 'Relaxed (2 s)'),
    el('option', { value: '0' }, 'Manual only (⌘S)'),
  ) as HTMLSelectElement;
  saveDelaySelect.value = String([0, 300, 800, 2000].includes(prefs.studioAutoSaveMs) ? prefs.studioAutoSaveMs : 800);
  saveDelaySelect.addEventListener('change', () => appPreferences.set({ studioAutoSaveMs: Number(saveDelaySelect.value) }));

  wrap.append(
    card(
      'Classic Outlook & Previews',
      'Configure how Classic Outlook renders and how Studio manages background preview work.',
      row(
        'Classic Outlook engine',
        'Use the instant browser model, or render via Word / Outlook on the local Windows worker.',
        segmented<OutlookEngine>(
          [
            { value: 'model', label: 'Emulated' },
            { value: 'word', label: 'Word (real)' },
            { value: 'outlook', label: 'Outlook (real)' },
          ],
          outlookEngine(),
          (engine) => {
            setOutlookEngine(engine);
            toast(`Classic Outlook preview set to ${engine}.`);
          },
        ),
        { keywords: 'outlook word real render windows worker classic' },
      ),
      row(
        'Render worker status',
        'Check whether the Windows Word/Outlook worker or Wine backend is reachable.',
        el('div', { class: `${CLS}-row-ctrl` }, workerBadge, checkWorkerBtn),
        { keywords: 'outlook worker status health check' },
      ),
      row(
        'Background pre-rendering',
        'Pre-render adjacent Velocity cases and neighbouring files while idle for instant switching.',
        switchControl(prefs.studioPrefetchNeighbours, 'Background pre-rendering', (on) => appPreferences.set({ studioPrefetchNeighbours: on })),
        { keywords: 'prefetch prerender background performance cpu' },
      ),
      row('Gmail clipping threshold (KB)', 'Highlight emails that exceed this size (Gmail clips at 102 KB).', clipInput, {
        keywords: 'gmail clip size warning kb limit',
      }),
    ),
  );

  wrap.append(
    card(
      'Local Folder Sync & Saving',
      'How Studio interacts with an opened folder on disk.',
      row(
        'Sync on window focus',
        'Automatically check for external edits (e.g. from VS Code or git pull) when returning to this tab.',
        switchControl(prefs.studioAutoSyncOnFocus, 'Sync on window focus', (on) => appPreferences.set({ studioAutoSyncOnFocus: on })),
        { keywords: 'folder sync focus vscode external edits' },
      ),
      row('Auto-save delay', 'Wait time after typing before persisting folder metadata and derived files.', saveDelaySelect, {
        keywords: 'autosave save delay debounce disk',
      }),
    ),
  );

  const toolSettings = loadStudioToolSettings(DEFAULT_VARIANT);
  const toolChecks = el('div', { class: `${CLS}-checks`, 'data-search': 'studio tools minify comb crush detergent entities' });
  for (const t of TOOLS) {
    const cb = el('input', { type: 'checkbox' }) as HTMLInputElement;
    cb.checked = !!toolSettings.tools[t.id];
    cb.addEventListener('change', () => {
      toolSettings.tools[t.id] = cb.checked;
      saveStudioToolSettings(toolSettings);
    });
    toolChecks.append(el('label', { class: `${CLS}-check-tile`, title: t.title }, cb, el('span', {}, t.label)));
  }
  const toolsCard = card('Studio HTML Pipeline Defaults', 'Default HTML processing tools enabled in Studio.');
  toolsCard.append(toolChecks);
  wrap.append(toolsCard);

  return wrap;
}
