/**
 * "Preview with data": the email rendered by the template language with
 * sample data, over the canvas, next to the data (JSON) it uses. Updates as
 * you edit the email or the data.
 */
import type { Editor } from 'grapesjs';
import { cmdGetMjml, cmdGetMjmlToHtml } from '../commands';
import { uiIcon } from '../icons';
import { resolveAssets } from '../library/context';
import { getTemplateDataStore, getTemplateLanguage } from '.';
import { scaffoldData } from './velocity';

const P = 'mjtplp';

const CSS = `
.${P}-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-width: 30px; height: 30px; margin-right: 4px; padding: 0 8px; border: 0; border-radius: 6px; font: 500 11px var(--mj-font);
  background: none; color: var(--mj-fg-2); font: 500 11px var(--mj-font); cursor: pointer; vertical-align: middle; }
.${P}-btn:hover { background: var(--mj-hover); color: var(--mj-fg); }
.${P}-btn[aria-pressed="true"] { background: var(--mj-accent-soft); color: var(--mj-fg); }
.${P}-btn svg { width: 16px; height: 16px; }
@media (max-width: 1240px) { .${P}-btn { padding: 0; } .${P}-btn span { display: none; } }
.${P} { position: absolute; inset: 0; z-index: 20; display: flex; background: var(--mj-canvas); font: 11px/16px var(--mj-font); color: var(--mj-fg); }
.${P}[hidden] { display: none; }
.${P}-stage { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.${P}-status { flex: none; display: flex; align-items: center; gap: 8px; min-height: 32px; padding: 6px 14px; color: var(--mj-fg-2); border-bottom: 1px solid var(--mj-line); }
.${P}-status[data-kind="error"] { color: var(--mj-danger); }
.${P}-status b { color: var(--mj-fg); font-weight: 600; }
.${P}-scroll { flex: 1; min-height: 0; overflow: auto; display: flex; justify-content: center; padding: 24px; }
.${P}-frame { flex: none; height: 100%; min-height: 400px; border: 0; background: #fff; border-radius: 2px; box-shadow: var(--mj-frame-shadow, 0 0 0 1px rgba(0,0,0,.1)); }
.${P}-data { flex: none; width: 300px; display: flex; flex-direction: column; border-left: 1px solid var(--mj-line); background: var(--mj-bg); }
.${P}-data-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 40px; padding: 0 8px 0 14px; border-bottom: 1px solid var(--mj-line); font-weight: 600; }
.${P}-link { border: 0; background: none; padding: 4px 6px; border-radius: 5px; color: var(--mj-accent); font: 500 11px var(--mj-font); cursor: pointer; }
.${P}-link:hover { background: var(--mj-hover); }
.${P}-json { flex: 1; min-height: 0; resize: none; margin: 0; padding: 10px 14px; border: 0; outline: none; background: var(--mj-bg); color: var(--mj-fg);
  font: 11.5px/17px var(--mj-mono, ui-monospace, monospace); font-variant-ligatures: none; tab-size: 2; user-select: text; }
.${P}-json:focus { box-shadow: inset 0 0 0 1px var(--mj-accent); }
.${P}-note { flex: none; padding: 8px 14px 12px; color: var(--mj-fg-3); border-top: 1px solid var(--mj-line); }
@media (max-width: 900px) { .${P}-data { width: 220px; } }
`;

const firstLine = (s: string) => String(s || '').split('\n').filter(Boolean).slice(0, 2).join(' — ');

export default function mountDataPreview(editor: Editor) {
  const lang = getTemplateLanguage();
  if (!lang || typeof document === 'undefined') return;
  if (!document.getElementById(`${P}-css`)) {
    const style = document.createElement('style');
    style.id = `${P}-css`;
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  const button = document.createElement('button');
  button.type = 'button';
  button.className = `${P}-btn`;
  button.setAttribute('aria-pressed', 'false');
  button.title = `Render the email with sample data (${lang.label})`;
  button.setAttribute('aria-label', 'Preview with data');
  button.innerHTML = `${uiIcon('data')}<span>Test data</span>`;

  const overlay = document.createElement('div');
  overlay.className = P;
  overlay.hidden = true;
  overlay.innerHTML = `
    <div class="${P}-stage">
      <div class="${P}-status" role="status"></div>
      <div class="${P}-scroll"><iframe class="${P}-frame" title="Email rendered with sample data" sandbox="allow-same-origin"></iframe></div>
    </div>
    <aside class="${P}-data" aria-label="Sample data">
      <div class="${P}-data-head"><span>Sample data</span><button type="button" class="${P}-link" title="Add every variable the email uses that the data doesn't have yet">Add missing</button></div>
      <textarea class="${P}-json" spellcheck="false" aria-label="Sample data (JSON)"></textarea>
      <div class="${P}-note"></div>
    </aside>`;
  const status = overlay.querySelector(`.${P}-status`) as HTMLElement;
  const frame = overlay.querySelector('iframe') as HTMLIFrameElement;
  const area = overlay.querySelector('textarea') as HTMLTextAreaElement;
  const fill = overlay.querySelector(`.${P}-link`) as HTMLButtonElement;
  const note = overlay.querySelector(`.${P}-note`) as HTMLElement;
  area.addEventListener('keydown', (e) => e.stopPropagation());

  let open = false;
  let loadedKey: string | null = null;
  let renderTimer: ReturnType<typeof setTimeout> | null = null;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;

  const setStatus = (html: string, kind: 'ok' | 'error' = 'ok') => {
    status.innerHTML = html;
    status.dataset.kind = kind;
  };
  const mjml = () => String(editor.runCommand(cmdGetMjml) || '');
  const parse = (): Record<string, any> | Error => {
    if (!area.value.trim()) return {};
    try {
      const data = JSON.parse(area.value);
      return data && typeof data === 'object' && !Array.isArray(data) ? data : new Error('Sample data must be a JSON object { … }');
    } catch (err: any) {
      return new Error(`Sample data isn't valid JSON: ${err?.message || err}`);
    }
  };

  async function loadData() {
    const store = getTemplateDataStore();
    const key = store.key();
    if (key === loadedKey) return;
    loadedKey = key;
    const saved = await store.load().catch(() => null);
    area.value = saved?.trim() ? saved : JSON.stringify(scaffoldData(lang!.variables(mjml())), null, 2);
    note.textContent = saved?.trim()
      ? 'Saved with this email.'
      : 'Generated from the variables this email uses. Edit it to try other cases; it is saved with the email.';
  }

  function render() {
    renderTimer = null;
    if (!open) return;
    const data = parse();
    if (data instanceof Error) return setStatus(data.message.replace(/</g, '&lt;'), 'error');
    let html = '';
    try {
      html = (editor.runCommand(cmdGetMjmlToHtml) as any)?.html || '';
    } catch (err: any) {
      return setStatus(`The email doesn't compile: ${firstLine(err?.message).replace(/</g, '&lt;')}`, 'error');
    }
    try {
      const out = lang!.render(resolveAssets(html), data);
      const y = frame.contentWindow?.scrollY || 0;
      frame.onload = () => {
        frame.contentWindow?.scrollTo(0, y);
        const h = frame.contentDocument?.documentElement.scrollHeight || 0;
        frame.style.height = `${Math.max(400, h)}px`;
      };
      frame.srcdoc = out;
      const width = (editor.Canvas.getFrameEl?.() as HTMLElement | undefined)?.offsetWidth || 600;
      frame.style.width = `${width}px`;
      setStatus(`<b>Preview with data</b> What recipients get with this sample data. Edits to the email and the data show here.`);
    } catch (err: any) {
      setStatus(`<b>${lang!.label} error</b> ${firstLine(err?.message).replace(/</g, '&lt;')}`, 'error');
    }
  }
  const schedule = (ms = 300) => {
    renderTimer && clearTimeout(renderTimer);
    renderTimer = setTimeout(render, ms);
  };

  area.addEventListener('input', () => {
    schedule(250);
    saveTimer && clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (parse() instanceof Error) return;
      getTemplateDataStore().save(area.value);
      note.textContent = 'Saved with this email.';
    }, 600);
  });
  fill.addEventListener('click', () => {
    const data = parse();
    if (data instanceof Error) return setStatus(data.message, 'error');
    area.value = JSON.stringify(scaffoldData(lang!.variables(mjml()), data), null, 2);
    area.dispatchEvent(new Event('input'));
  });

  async function setOpen(next: boolean) {
    open = next;
    button.setAttribute('aria-pressed', String(next));
    overlay.hidden = !next;
    if (!next) return;
    await loadData();
    render();
  }
  button.addEventListener('click', () => setOpen(!open));

  editor.on('update', () => open && schedule());
  // Another email opened (workspace): its own data.
  editor.on('workspace:state', async () => {
    if (!open || getTemplateDataStore().key() === loadedKey) return;
    await loadData();
    schedule(0);
  });
  editor.Commands.add('mjml-template-preview', { run: () => setOpen(true), stop: () => setOpen(false) });

  editor.onReady(() => {
    const canvasEl = editor.Canvas.getElement?.() as HTMLElement | undefined;
    canvasEl?.appendChild(overlay);
    const options = editor.Panels.getPanel('options')?.view?.el as HTMLElement | undefined;
    options?.prepend(button);
  });
}
