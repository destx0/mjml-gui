/**
 * "Rules" (Export checks): which checks run in this project, and the
 * project's own rules (a pattern, a message, where to look). Saved in
 * project.json with the project. The window is LintRules.svelte.
 */
import type { Editor } from 'grapesjs';
import { mountComponent } from '../ui/kit/mount';
import { type LintConfig, lintConfig, saveLintConfig } from './lintConfig';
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
  const known = new Set<string>();
  const add = (group: string, id: string, label: string) => {
    if (known.has(id)) return;
    known.add(id);
    const g = groups.get(group) || (groups.set(group, new Map()), groups.get(group)!);
    g.set(id, label);
  };
  Object.entries(QUALITY_RULES).forEach(([id, r]) => add(r.group, id, r.label));
  Object.entries(BLOCK_RULES).forEach(([id, label]) => add(/^link|vague/.test(id) ? 'Links' : /alt|contrast/.test(id) ? 'Accessibility' : 'Deliverability', id, label));
  Object.entries(OTHER_RULES).forEach(([id, label]) => add(/^link/.test(id) ? 'Links' : id === 'preheader' ? 'Accessibility' : 'Deliverability', id, label));
  return ['Accessibility', 'Links', 'Deliverability'].filter((g) => groups.has(g)).map((g) => ({ group: g, rules: Array.from(groups.get(g)!) }));
}

export async function openLintRules(editor: Editor): Promise<void> {
  const { default: LintRules } = await import('./LintRules.svelte');
  const host = document.createElement('div');
  host.className = 'ui';
  const { off, custom } = lintConfig(editor);
  const save = (next: LintConfig) => {
    void saveLintConfig(editor, next);
    editor.Modal.close();
  };
  const view = mountComponent(LintRules, { groups: allRules(), off, custom, save }, host);
  editor.Modal.open({ title: 'Checks', content: host, attributes: { class: 'mjml-export-modal mah-rules-modal' } }).onceClose(view.destroy);
}
