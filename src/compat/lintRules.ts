/**
 * "Rules" (Export checks): which checks run in this project, and the
 * project's own rules (a pattern, a message, where to look). Saved in
 * project.json with the project.
 */
import type { Editor } from 'grapesjs';
import { uiIcon } from '../icons';
import { CustomRule, LintScope, lintConfig, saveLintConfig } from './lintConfig';
import { QUALITY_RULES } from './quality';
import { BLOCK_RULES } from '../mah/editor/issues';

const OTHER_RULES: Record<string, string> = {
  preheader: 'No preview text',
  size: 'Email size vs Gmail clipping',
  'style-size': '<style> size vs Gmail’s 16 KB',
  bgcolor: 'Coloured tables without bgcolor',
  'vml-percent': 'Outlook shapes sized in %',
  entities: 'Broken HTML entities',
  'link-script': 'javascript: links',
  'link-space': 'Web addresses with spaces',
  'image-size': 'Images over 1 MB',
};

/** Every rule a check can come from, id → label, grouped. */
export function allRules(): { group: string; rules: [string, string][] }[] {
  const groups = new Map<string, Map<string, string>>();
  const add = (group: string, id: string, label: string) => {
    const g = groups.get(group) || (groups.set(group, new Map()), groups.get(group)!);
    g.has(id) || g.set(id, label);
  };
  Object.entries(QUALITY_RULES).forEach(([id, r]) => add(r.group, id, r.label));
  Object.entries(BLOCK_RULES).forEach(([id, label]) => add(/^link|vague/.test(id) ? 'Links' : /alt|contrast/.test(id) ? 'Accessibility' : 'Deliverability', id, label));
  Object.entries(OTHER_RULES).forEach(([id, label]) => add(/^link/.test(id) ? 'Links' : id === 'preheader' ? 'Accessibility' : 'Deliverability', id, label));
  return ['Accessibility', 'Links', 'Deliverability'].filter((g) => groups.has(g)).map((g) => ({ group: g, rules: Array.from(groups.get(g)!) }));
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  cls && (n.className = cls);
  text && (n.textContent = text);
  return n;
};

export function openLintRules(editor: Editor): void {
  ensureCss();
  const cfg = lintConfig(editor);
  const off = new Set(cfg.off);
  const custom: CustomRule[] = cfg.custom.map((c) => ({ ...c }));
  const wrap = el('div', 'mah-rules');

  const builtIn = el('div', 'mah-rules-groups');
  allRules().forEach(({ group, rules }) => {
    const g = el('div', 'mah-rules-group');
    g.appendChild(el('div', 'mah-rules-head', group));
    rules.forEach(([id, label]) => {
      const row = el('label', 'mah-rules-row');
      const box = el('input') as HTMLInputElement;
      box.type = 'checkbox';
      box.checked = !off.has(id);
      box.addEventListener('change', () => (box.checked ? off.delete(id) : off.add(id)));
      row.title = id;
      row.append(box, el('span', '', label));
      g.appendChild(row);
    });
    builtIn.appendChild(g);
  });

  const own = el('div', 'mah-rules-own');
  own.appendChild(el('div', 'mah-rules-head', 'This project’s rules'));
  const hint = el('div', 'mah-rules-hint', 'A pattern (regular expression, any case) to look for, and what to say when it’s found.');
  const rows = el('div', 'mah-rules-custom');
  const paint = () => {
    rows.innerHTML = '';
    custom.forEach((r, i) => {
      const row = el('div', 'mah-rules-crow');
      const msg = el('input') as HTMLInputElement;
      msg.placeholder = 'Message (“Placeholder text left in”)';
      msg.value = r.message;
      msg.addEventListener('input', () => (r.message = msg.value));
      const pat = el('input', 'mono') as HTMLInputElement;
      pat.placeholder = 'Pattern (lorem ipsum|TODO)';
      pat.value = r.pattern;
      pat.addEventListener('input', () => {
        r.pattern = pat.value;
        let ok = true;
        try {
          new RegExp(pat.value);
        } catch {
          ok = false;
        }
        pat.toggleAttribute('data-bad', !ok);
      });
      const scope = el('select') as HTMLSelectElement;
      scope.innerHTML = '<option value="text">Visible text</option><option value="html">Compiled HTML</option><option value="source">.mah source</option>';
      scope.value = r.scope;
      scope.title = 'Where to look';
      scope.addEventListener('change', () => (r.scope = scope.value as LintScope));
      const level = el('select') as HTMLSelectElement;
      level.innerHTML = '<option value="warn">Warning</option><option value="info">Note</option>';
      level.value = r.level;
      level.addEventListener('change', () => (r.level = level.value as 'warn' | 'info'));
      const del = el('button', 'mah-rules-del');
      del.type = 'button';
      del.innerHTML = uiIcon('close');
      del.title = 'Remove this rule';
      del.addEventListener('click', () => (custom.splice(i, 1), paint()));
      row.append(msg, pat, scope, level, del);
      rows.appendChild(row);
    });
  };
  paint();
  const addBtn = el('button', 'mah-rules-btn');
  addBtn.type = 'button';
  addBtn.innerHTML = `${uiIcon('plus')}<span>Rule</span>`;
  addBtn.addEventListener('click', () => {
    custom.push({ id: '', pattern: '', message: '', level: 'warn', scope: 'text' });
    paint();
    (rows.lastElementChild?.querySelector('input') as HTMLInputElement | null)?.focus();
  });
  own.append(hint, rows, addBtn);

  const foot = el('div', 'mah-rules-foot');
  const save = el('button', 'mah-rules-btn is-primary', 'Save');
  save.type = 'button';
  save.addEventListener('click', async () => {
    await saveLintConfig(editor, {
      off: Array.from(off),
      custom: custom.filter((c) => c.pattern.trim()).map((c) => ({ ...c, id: c.id || c.message || c.pattern })),
    });
    editor.Modal.close();
  });
  foot.appendChild(save);
  wrap.append(builtIn, own, foot);
  editor.Modal.open({ title: 'Checks', content: wrap });
}

function ensureCss() {
  if (document.head.querySelector('style[data-mah-rules]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-mah-rules', '');
  style.textContent = `
.mah-rules { display: grid; gap: 16px; font: 12px/1.45 var(--mj-font, sans-serif); color: var(--mj-fg); min-width: 560px; }
.mah-rules-groups { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
.mah-rules-head { font-size: 11px; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; color: var(--mj-fg-3); margin-bottom: 6px; }
.mah-rules-row { display: flex; align-items: flex-start; gap: 6px; padding: 2px 0; color: var(--mj-fg-2); cursor: pointer; }
.mah-rules-row input { margin: 2px 0 0; accent-color: var(--mj-accent); }
.mah-rules-hint { color: var(--mj-fg-3); margin-bottom: 8px; }
.mah-rules-custom { display: grid; gap: 6px; margin-bottom: 8px; }
.mah-rules-crow { display: grid; grid-template-columns: 1.3fr 1fr 110px 90px 22px; gap: 6px; align-items: center; }
.mah-rules-crow input, .mah-rules-crow select { height: 26px; min-width: 0; padding: 0 7px; border: 1px solid var(--mj-line-2, rgba(255,255,255,.12)); border-radius: 5px; background: var(--mj-input, rgba(0,0,0,.2)); color: var(--mj-fg); font: inherit; }
.mah-rules-crow .mono { font-family: var(--mj-mono, ui-monospace, monospace); }
.mah-rules-crow input[data-bad] { border-color: var(--mj-override, #e69875); }
.mah-rules-del { border: 0; background: none; color: var(--mj-fg-3); cursor: pointer; padding: 0; display: inline-flex; }
.mah-rules-del svg { width: 13px; height: 13px; }
.mah-rules-btn { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border: 0; border-radius: 6px; cursor: pointer; background: var(--mj-bg-2); color: var(--mj-fg); font: 500 12px var(--mj-font, sans-serif); }
.mah-rules-btn svg { width: 13px; height: 13px; }
.mah-rules-btn.is-primary { background: var(--mj-accent); color: var(--mj-accent-fg); }
.mah-rules-foot { display: flex; justify-content: flex-end; }
`;
  document.head.appendChild(style);
}
